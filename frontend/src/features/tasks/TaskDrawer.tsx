import { useQuery } from '@tanstack/react-query';
import { AlertTriangle, ArrowRight, Diamond, Flame, Link2, Pin, Plus, Trash2, X } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { qk, tasksApi } from '@/api';
import type { Dependency, DependencyType, ID, Person, Priority, TaskPatch, TaskRow, TaskStatus } from '@/api/types';
import { EChart } from '@/components/EChart';
import {
  Badge, Button, Checkbox, ColorPicker, DatePicker, Drawer, Field, IconButton, Input, ProgressRing, Select, Skeleton, Switch, Textarea, Tooltip, confirm,
} from '@/components/ui';
import { cn } from '@/lib/cn';
import { formatDate, formatShort } from '@/lib/dates';
import { STATUS_LABEL, STATUS_TONE, days as fmtDays, signedPts } from '@/lib/format';
import { useCan } from '@/lib/permissions';
import { useCreateDependency, useDeleteDependency, useDeleteTask, useUpdateTask } from '../projects/hooks';
import { ancestors, descendantIds, orderTree, wbsMap } from '../projects/tree';
import { PRIORITY_OPTIONS, STATUS_OPTIONS, displayStatus } from './bits';

interface Draft {
  name: string; description: string; assignee_id: ID | null; allocation_pct: number; duration_days: number | null;
  pinned_start: string | null; pinned_end: string | null; weight: number | null; is_milestone: boolean; sequential_children: boolean;
  status: TaskStatus; priority: Priority; color: string | null;
}

const toDraft = (t: TaskRow): Draft => ({
  name: t.name, description: t.description ?? '', assignee_id: t.assignee_id, allocation_pct: t.allocation_pct, duration_days: t.duration_days,
  pinned_start: t.pinned_start, pinned_end: t.pinned_end, weight: t.weight, is_milestone: t.is_milestone, sequential_children: t.sequential_children,
  status: t.status, priority: t.priority, color: t.color,
});

function diff(a: Draft, b: Draft): TaskPatch {
  const out: Record<string, unknown> = {};
  for (const k of Object.keys(a) as (keyof Draft)[]) {
    if (a[k] !== b[k]) out[k] = k === 'description' ? (b[k] || null) : b[k];
  }
  return out as TaskPatch;
}

export function TaskDrawer({ projectId, taskId, rows, dependencies, personById, people, onClose, onOpenTask }: {
  projectId: ID; taskId: ID | null; rows: TaskRow[]; dependencies: Dependency[]; personById: Map<number, Person>; people: Person[];
  onClose: () => void; onOpenTask: (id: ID) => void;
}) {
  const task = rows.find((r) => r.id === taskId) ?? null;
  const open = taskId != null;
  return (
    <Drawer
      open={open}
      onClose={onClose}
      width="lg"
      title={task ? task.name : 'Task'}
      subtitle={task ? <TaskSubtitle task={task} rows={rows} /> : undefined}
    >
      {open && !task ? (
        rows.length ? <p className="text-sm text-muted">This task no longer exists.</p> : <div className="space-y-3"><Skeleton className="h-8" /><Skeleton className="h-40" /></div>
      ) : task ? (
        <TaskBody key={task.id} projectId={projectId} task={task} rows={rows} dependencies={dependencies} personById={personById} people={people} onClose={onClose} onOpenTask={onOpenTask} />
      ) : null}
    </Drawer>
  );
}

function TaskSubtitle({ task, rows }: { task: TaskRow; rows: TaskRow[] }) {
  const ordered = useMemo(() => orderTree(rows), [rows]);
  const byId = useMemo(() => new Map(ordered.map((r) => [r.id, r])), [ordered]);
  const wbs = useMemo(() => wbsMap(ordered), [ordered]);
  const path = ancestors(byId, task).map((a) => a.name);
  return (
    <span className="flex items-center gap-2">
      <span className="font-mono">{wbs.get(task.id)}</span>
      {path.length > 0 && <span className="truncate">{path.join(' › ')}</span>}
    </span>
  );
}

function TaskBody({ projectId, task, rows, dependencies, personById, people, onClose, onOpenTask }: {
  projectId: ID; task: TaskRow; rows: TaskRow[]; dependencies: Dependency[]; personById: Map<number, Person>; people: Person[];
  onClose: () => void; onOpenTask: (id: ID) => void;
}) {
  const admin = useCan()('edit');
  const update = useUpdateTask(projectId);
  const del = useDeleteTask(projectId);
  const base = useMemo(() => toDraft(task), [task]);
  const [draft, setDraft] = useState<Draft>(base);
  useEffect(() => setDraft(base), [base]);
  const changes = diff(base, draft);
  const dirty = Object.keys(changes).length > 0;
  const set = <K extends keyof Draft>(k: K, v: Draft[K]) => setDraft((d) => ({ ...d, [k]: v }));

  const isParent = task.has_children;
  const inheritedId = task.assignee_id == null ? task.effective_assignee_id : null;
  const inherited = inheritedId != null ? personById.get(inheritedId) : undefined;
  const pinErr = draft.pinned_start && draft.pinned_end && draft.pinned_end < draft.pinned_start ? 'End is before start' : null;

  const save = () => { if (dirty && !pinErr) update.mutate({ id: task.id, patch: changes }); };
  const remove = async () => {
    if (await confirm({ title: `Delete “${task.name}”?`, description: isParent ? 'All subtasks are deleted too.' : 'Its dependencies and progress history are removed.', confirmLabel: 'Delete', danger: true })) {
      del.mutate(task.id, { onSuccess: onClose });
    }
  };

  const assigneeOptions = [
    { value: '', label: inherited ? `Inherit (${inherited.name})` : 'Unassigned / inherit' },
    ...people.filter((p) => p.active || p.id === task.assignee_id).map((p) => ({ value: String(p.id), label: p.name })),
  ];

  return (
    <div className="space-y-6 pb-4">
      {/* summary */}
      <div className="flex items-center gap-4 rounded-xl border border-border/70 bg-surface-2/40 p-4">
        <ProgressRing value={task.percent} planned={task.planned_percent} size={64} label={<span className="text-sm font-semibold tabular-nums">{Math.round(task.percent)}%</span>} />
        <div className="grid flex-1 grid-cols-3 gap-3 text-sm">
          <Stat label="Start" value={formatDate(task.computed_start)} pinned={!!task.pinned_start} />
          <Stat label="End" value={formatDate(task.computed_end)} pinned={!!task.pinned_end} />
          <Stat label="Slack" value={task.slack_days == null ? '—' : fmtDays(task.slack_days)} />
          <Stat label="Planned" value={`${Math.round(task.planned_percent)}%`} />
          <Stat label="Variance" value={<span className={cn(task.percent - task.planned_percent < -5 && 'text-warning')}>{signedPts(task.percent - task.planned_percent, 0)}</span>} />
          <div>
            <div className="pf-label mb-0.5">Flags</div>
            <div className="flex flex-wrap gap-1">
              <Badge tone={STATUS_TONE[displayStatus(task)]} dot>{STATUS_LABEL[displayStatus(task)]}</Badge>
              {task.is_critical && <Badge tone="danger" icon={<Flame className="h-3 w-3" />}>Critical</Badge>}
              {task.is_milestone && <Badge tone="warning" icon={<Diamond className="h-3 w-3" />}>Milestone</Badge>}
            </div>
          </div>
        </div>
      </div>

      {task.conflict && (
        <div className="flex items-start gap-2.5 rounded-lg border border-warning/30 bg-warning/10 px-3.5 py-2.5 text-sm text-warning" role="alert">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
          <div><div className="font-medium">Scheduling conflict</div><div className="text-warning/90">{task.conflict}</div></div>
        </div>
      )}

      {/* fields */}
      <fieldset disabled={!admin} className="grid grid-cols-2 gap-4">
        <Field label="Name" className="col-span-2">
          {(id) => <Input id={id} value={draft.name} onChange={(e) => set('name', e.target.value)} />}
        </Field>
        <Field label="Description" className="col-span-2">
          {(id) => <Textarea id={id} rows={3} value={draft.description} onChange={(e) => set('description', e.target.value)} placeholder="Notes, acceptance criteria, links…" />}
        </Field>
        <Field label="Assignee" hint={task.assignee_id == null && inherited ? 'Inherited from the nearest ancestor' : undefined}>
          {(id) => <Select id={id} options={assigneeOptions} value={draft.assignee_id == null ? '' : String(draft.assignee_id)} onChange={(v) => set('assignee_id', v ? Number(v) : null)} disabled={!admin} />}
        </Field>
        {!isParent && !draft.is_milestone ? (
          <Field label="Allocation %" hint="Share of the assignee's day">
            {(id) => <Input id={id} type="number" min={1} max={100} value={draft.allocation_pct} onChange={(e) => set('allocation_pct', Math.min(100, Math.max(1, Number(e.target.value) || 1)))} rightSlot={<span className="text-xs text-muted">%</span>} />}
          </Field>
        ) : <div />}
        {!isParent && !draft.is_milestone && (
          <Field label="Effort (working days)" hint="At 100% allocation">
            {(id) => <Input id={id} type="number" min={0} step={0.5} value={draft.duration_days ?? ''} onChange={(e) => set('duration_days', e.target.value === '' ? null : Number(e.target.value))} rightSlot={<span className="text-xs text-muted">days</span>} />}
          </Field>
        )}
        {!isParent && (
          <Field label="Weight" hint={`Defaults to effort (${task.duration_days ?? 0})`}>
            {(id) => <Input id={id} type="number" min={0} step={0.5} placeholder="auto" value={draft.weight ?? ''} onChange={(e) => set('weight', e.target.value === '' ? null : Number(e.target.value))} />}
          </Field>
        )}
        <Field label="Status">
          {(id) => <Select id={id} options={STATUS_OPTIONS} value={draft.status} onChange={(v) => set('status', v as TaskStatus)} disabled={!admin || isParent} />}
        </Field>
        <Field label="Priority">
          {(id) => <Select id={id} options={PRIORITY_OPTIONS} value={draft.priority} onChange={(v) => set('priority', v as Priority)} disabled={!admin} />}
        </Field>
        {!isParent && (
          <>
            <Field label="Pinned start" hint="Overrides dependency-driven start">
              {(id) => <DatePicker id={id} value={draft.pinned_start} clearable disabled={!admin} onChange={(v) => set('pinned_start', v)} placeholder="Auto" />}
            </Field>
            <Field label="Pinned end" error={pinErr}>
              {(id) => <DatePicker id={id} value={draft.pinned_end} clearable disabled={!admin || draft.is_milestone} onChange={(v) => set('pinned_end', v)} placeholder="Auto" invalid={!!pinErr} />}
            </Field>
          </>
        )}
        <div className="col-span-2 flex flex-wrap gap-6">
          {!isParent && <Switch checked={draft.is_milestone} onChange={(v) => set('is_milestone', v)} disabled={!admin} label="Milestone" description="Zero duration marker" />}
          {isParent && <Switch checked={draft.sequential_children} onChange={(v) => set('sequential_children', v)} disabled={!admin} label="Sequential children" description="Each subtask starts after the previous one" />}
        </div>
        <div className="col-span-2">
          <div className="mb-1.5 flex items-center gap-3 text-xs font-medium text-muted">
            Bar color
            {draft.color && admin && <button type="button" className="text-accent hover:underline" onClick={() => set('color', null)}>Use project color</button>}
          </div>
          {admin ? <ColorPicker value={draft.color} onChange={(c) => set('color', c)} /> : <span className="inline-block h-5 w-5 rounded-full border border-border" style={{ background: draft.color ?? 'transparent' }} />}
        </div>
      </fieldset>

      {admin && (
        <div className="sticky bottom-0 -mx-6 flex items-center gap-2 border-t border-border/70 bg-surface/95 px-6 py-3 backdrop-blur">
          <Button variant="danger" size="sm" leftIcon={<Trash2 className="h-4 w-4" />} onClick={remove} loading={del.isPending}>Delete</Button>
          <span className="flex-1" />
          {dirty && <Button variant="ghost" size="sm" onClick={() => setDraft(base)}>Discard</Button>}
          <Button variant="primary" size="sm" disabled={!dirty || !!pinErr} loading={update.isPending} onClick={save}>Save changes</Button>
        </div>
      )}

      <DependencyEditor projectId={projectId} task={task} rows={rows} dependencies={dependencies} onOpenTask={onOpenTask} />
      {!isParent && <ProgressHistory taskId={task.id} />}
    </div>
  );
}

function Stat({ label, value, pinned }: { label: string; value: React.ReactNode; pinned?: boolean }) {
  return (
    <div className="min-w-0">
      <div className="pf-label mb-0.5">{label}</div>
      <div className="flex items-center gap-1 truncate tabular-nums">{pinned && <Tooltip content="Pinned"><Pin className="h-3 w-3 text-accent" /></Tooltip>}{value}</div>
    </div>
  );
}

/* ------------------------------------------------------------------ dependencies */
function DependencyEditor({ projectId, task, rows, dependencies, onOpenTask }: {
  projectId: ID; task: TaskRow; rows: TaskRow[]; dependencies: Dependency[]; onOpenTask: (id: ID) => void;
}) {
  const admin = useCan()('edit');
  const create = useCreateDependency(projectId);
  const remove = useDeleteDependency(projectId);
  const byId = useMemo(() => new Map(rows.map((r) => [r.id, r])), [rows]);
  const wbs = useMemo(() => wbsMap(orderTree(rows)), [rows]);
  const preds = dependencies.filter((d) => d.successor_id === task.id);
  const succs = dependencies.filter((d) => d.predecessor_id === task.id);

  const [adding, setAdding] = useState(false);
  const [form, setForm] = useState<{ other: string; dir: 'pred' | 'succ'; type: DependencyType; lag: number }>({ other: '', dir: 'pred', type: 'FS', lag: 0 });

  const blocked = useMemo(() => {
    const s = new Set<ID>([task.id, ...descendantIds(rows, task.id)]);
    for (const a of ancestors(byId, task)) s.add(a.id);
    return s;
  }, [rows, task, byId]);
  const options = orderTree(rows)
    .filter((r) => !blocked.has(r.id))
    .map((r) => ({ value: String(r.id), label: `${wbs.get(r.id) ?? ''}  ${'  '.repeat(r.depth)}${r.name}` }));

  const submit = () => {
    if (!form.other) return;
    const other = Number(form.other);
    create.mutate(
      form.dir === 'pred'
        ? { predecessor_id: other, successor_id: task.id, type: form.type, lag_days: form.lag }
        : { predecessor_id: task.id, successor_id: other, type: form.type, lag_days: form.lag },
      { onSuccess: () => { setAdding(false); setForm((f) => ({ ...f, other: '', lag: 0 })); } },
    );
  };

  const DepRow = ({ d, otherId, dir }: { d: Dependency; otherId: ID; dir: 'pred' | 'succ' }) => {
    const other = byId.get(otherId);
    return (
      <li className="group flex items-center gap-2.5 rounded-lg px-2 py-1.5 text-sm hover:bg-surface-2/60">
        <Badge tone={d.type === 'FS' ? 'info' : 'accent'} className="font-mono">{d.type}</Badge>
        {dir === 'pred' ? <span className="text-xs text-muted">after</span> : <span className="text-xs text-muted">before</span>}
        <button type="button" className="min-w-0 flex-1 truncate text-left hover:text-accent" onClick={() => onOpenTask(otherId)}>
          <span className="mr-1.5 font-mono text-[0.6875rem] text-muted">{wbs.get(otherId)}</span>{other?.name ?? `Task #${otherId}`}
        </button>
        {d.lag_days !== 0 && <span className="text-xs tabular-nums text-muted">{d.lag_days > 0 ? '+' : ''}{d.lag_days}d lag</span>}
        <span className="text-xs tabular-nums text-muted">{formatShort(dir === 'pred' ? other?.computed_end : other?.computed_start)}</span>
        {admin && (
          <IconButton label="Remove dependency" size="xs" variant="danger" className="opacity-0 group-hover:opacity-100 focus:opacity-100" onClick={() => remove.mutate(d.id)}>
            <X className="h-3.5 w-3.5" />
          </IconButton>
        )}
      </li>
    );
  };

  return (
    <section aria-labelledby="deps-h">
      <div className="mb-2 flex items-center justify-between">
        <h3 id="deps-h" className="flex items-center gap-2 text-sm font-semibold"><Link2 className="h-4 w-4 text-muted" />Dependencies</h3>
        {admin && !adding && <Button size="xs" variant="ghost" leftIcon={<Plus className="h-3.5 w-3.5" />} onClick={() => setAdding(true)}>Add</Button>}
      </div>
      {!preds.length && !succs.length && !adding && <p className="text-sm text-muted">No dependencies. {task.parent_id != null && 'Inherits its parent’s predecessors.'}</p>}
      {preds.length > 0 && (
        <>
          <div className="pf-label mb-1 mt-1">Waits for</div>
          <ul>{preds.map((d) => <DepRow key={d.id} d={d} otherId={d.predecessor_id} dir="pred" />)}</ul>
        </>
      )}
      {succs.length > 0 && (
        <>
          <div className="pf-label mb-1 mt-3">Blocks</div>
          <ul>{succs.map((d) => <DepRow key={d.id} d={d} otherId={d.successor_id} dir="succ" />)}</ul>
        </>
      )}
      {adding && (
        <div className="mt-3 grid grid-cols-[auto_1fr] items-end gap-3 rounded-xl border border-border/70 bg-surface-2/40 p-3.5">
          <Field label="This task">
            {(id) => <Select id={id} value={form.dir} onChange={(v) => setForm((f) => ({ ...f, dir: v as 'pred' | 'succ' }))} options={[{ value: 'pred', label: 'waits for' }, { value: 'succ', label: 'blocks' }]} />}
          </Field>
          <Field label="Task">
            {(id) => <Select id={id} value={form.other} placeholder="Choose a task…" onChange={(v) => setForm((f) => ({ ...f, other: v }))} options={options} />}
          </Field>
          <Field label="Type">
            {(id) => <Select id={id} value={form.type} onChange={(v) => setForm((f) => ({ ...f, type: v as DependencyType }))} options={[{ value: 'FS', label: 'Finish → Start' }, { value: 'SS', label: 'Start → Start' }]} />}
          </Field>
          <Field label="Lag (working days, may be negative)">
            {(id) => <Input id={id} type="number" step={1} value={form.lag} onChange={(e) => setForm((f) => ({ ...f, lag: Math.trunc(Number(e.target.value) || 0) }))} />}
          </Field>
          <div className="col-span-2 flex items-center justify-between">
            <span className="flex items-center gap-1.5 text-xs text-muted">
              {form.dir === 'pred' ? <>Other <ArrowRight className="h-3 w-3" /> this</> : <>This <ArrowRight className="h-3 w-3" /> other</>}
              {' · '}{form.type === 'FS' ? 'starts after the predecessor finishes' : 'starts when the predecessor starts'}
            </span>
            <div className="flex gap-2">
              <Button size="sm" variant="ghost" onClick={() => setAdding(false)}>Cancel</Button>
              <Button size="sm" variant="primary" disabled={!form.other} loading={create.isPending} onClick={submit}>Add dependency</Button>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}

/* ------------------------------------------------------------------ progress history */
function ProgressHistory({ taskId }: { taskId: ID }) {
  const q = useQuery({ queryKey: qk.taskHistory(taskId), queryFn: () => tasksApi.progressHistory(taskId) });
  const logs = useMemo(() => [...(q.data ?? [])].sort((a, b) => a.week_start.localeCompare(b.week_start)), [q.data]);
  const [showAll, setShowAll] = useState(false);
  return (
    <section aria-labelledby="hist-h">
      <h3 id="hist-h" className="mb-2 text-sm font-semibold">Progress history</h3>
      {q.isLoading ? <Skeleton className="h-32" /> : !logs.length ? (
        <p className="text-sm text-muted">No progress logged yet. Use the Weekly Update to record progress.</p>
      ) : (
        <>
          <EChart
            height={130}
            ariaLabel="Progress history chart"
            option={(t) => ({
              grid: { left: 4, right: 8, top: 10, bottom: 4 },
              tooltip: { trigger: 'axis', valueFormatter: (v: number) => `${Math.round(v)}%` },
              xAxis: { type: 'category', data: logs.map((l) => formatShort(l.week_start)), boundaryGap: false, axisLabel: { fontSize: 10 } },
              yAxis: { type: 'value', max: 100, splitNumber: 2, axisLabel: { fontSize: 10, formatter: '{value}%' } },
              series: [{
                type: 'line', step: 'end', data: logs.map((l) => l.percent_complete), symbolSize: 5,
                lineStyle: { color: t.accent, width: 2 }, itemStyle: { color: t.accent },
                areaStyle: { color: { type: 'linear', x: 0, y: 0, x2: 0, y2: 1, colorStops: [{ offset: 0, color: t.accent.replace(')', ' / 0.3)') }, { offset: 1, color: t.accent.replace(')', ' / 0)') }] } },
              }],
            })}
          />
          <ul className="mt-2 divide-y divide-border/40 text-sm">
            {[...logs].reverse().slice(0, showAll ? undefined : 4).map((l) => (
              <li key={l.id} className="flex items-start gap-3 py-1.5">
                <span className="w-20 shrink-0 text-xs tabular-nums text-muted">wk {formatShort(l.week_start)}</span>
                <span className="w-12 shrink-0 font-medium tabular-nums">{Math.round(l.percent_complete)}%</span>
                {l.delta_entered != null && <Badge tone="info">+{l.delta_entered}</Badge>}
                <span className="min-w-0 flex-1 text-xs text-muted">{l.note}</span>
              </li>
            ))}
          </ul>
          {logs.length > 4 && <Checkbox checked={showAll} onChange={setShowAll} label={`Show all ${logs.length} entries`} />}
        </>
      )}
    </section>
  );
}
