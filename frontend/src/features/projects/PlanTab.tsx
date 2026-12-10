import {
  AlertTriangle, ArrowDownToLine, ArrowUpToLine, ChevronDown, ChevronRight, ChevronsDownUp, ChevronsUpDown, CornerDownRight, Diamond,
  Flame, GripVertical, IndentDecrease, IndentIncrease, ListTree, MoreHorizontal, PanelRightOpen, Pin, Plus, Search, Trash2,
} from 'lucide-react';
import { useMemo, useRef, useState, type DragEvent } from 'react';
import type { ID, Person, Priority, Project, TaskRow, TaskStatus } from '@/api/types';
import { Badge, Button, EmptyState, IconButton, Input, Menu, ProgressBar, SkeletonTable, Tooltip, confirm } from '@/components/ui';
import { cn } from '@/lib/cn';
import { formatShort } from '@/lib/dates';
import { PRIORITY_LABEL, PRIORITY_TONE, STATUS_LABEL, STATUS_TONE } from '@/lib/format';
import { useCan } from '@/lib/permissions';
import {
  AssigneeChip, CellSelect, EditableNumber, EditableText, PRIORITY_OPTIONS, STATUS_OPTIONS, displayStatus,
} from '../tasks/bits';
import { useCreateTask, useDeleteTask, useMoveTask, useUpdateTask } from './hooks';
import { childrenMap, computeMove, orderTree, visibleRows, wbsMap, type DropPosition } from './tree';

const GRID = 'grid grid-cols-[28px_52px_minmax(240px,1fr)_170px_64px_72px_76px_76px_140px_118px_92px_52px_36px] items-center';

export function PlanTab({ project, rows, loading, personById, people, onOpenTask }: {
  project: Project; rows: TaskRow[] | undefined; loading: boolean; personById: Map<number, Person>; people: Person[]; onOpenTask: (id: ID) => void;
}) {
  const can = useCan();
  const admin = can('edit');
  const pid = project.id;
  const update = useUpdateTask(pid);
  const create = useCreateTask(pid);
  const del = useDeleteTask(pid);
  const move = useMoveTask(pid);

  const [collapsed, setCollapsed] = useState<Set<ID>>(() => new Set());
  const [q, setQ] = useState('');
  const [drag, setDrag] = useState<{ id: ID; over: ID | null; pos: DropPosition | null } | null>(null);
  const [newName, setNewName] = useState('');
  const newRef = useRef<HTMLInputElement>(null);
  const clickTimer = useRef<number | null>(null);

  const ordered = useMemo(() => orderTree(rows ?? []), [rows]);
  const byId = useMemo(() => new Map(ordered.map((r) => [r.id, r])), [ordered]);
  const wbs = useMemo(() => wbsMap(ordered), [ordered]);
  const kids = useMemo(() => childrenMap(ordered), [ordered]);

  const shown = useMemo(() => {
    const term = q.trim().toLowerCase();
    if (!term) return visibleRows(ordered, collapsed);
    const keep = new Set<ID>();
    for (const r of ordered) {
      if (!r.name.toLowerCase().includes(term)) continue;
      let cur: TaskRow | undefined = r;
      while (cur) { keep.add(cur.id); cur = cur.parent_id != null ? byId.get(cur.parent_id) : undefined; }
    }
    return ordered.filter((r) => keep.has(r.id));
  }, [ordered, collapsed, q, byId]);

  const peopleOptions = useMemo(
    () => [{ value: '', label: 'Inherit from parent' }, ...people.filter((p) => p.active).map((p) => ({ value: String(p.id), label: p.name }))],
    [people],
  );

  const toggle = (id: ID) => setCollapsed((s) => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n; });
  const parents = ordered.filter((r) => r.has_children).map((r) => r.id);
  const allCollapsed = parents.length > 0 && parents.every((id) => collapsed.has(id));

  const patch = (id: ID, p: Parameters<typeof update.mutate>[0]['patch']) => update.mutate({ id, patch: p, silent: true });

  const addTask = (parentId: ID | null, name = 'New task', open = true) => {
    const siblings = kids.get(parentId) ?? [];
    create.mutate(
      { project_id: pid, parent_id: parentId, name, duration_days: 1, sort_order: siblings.length },
      { onSuccess: (t) => { if (parentId != null) setCollapsed((s) => { const n = new Set(s); n.delete(parentId); return n; }); if (open) onOpenTask(t.id); } },
    );
  };

  const remove = async (r: TaskRow) => {
    const n = r.has_children ? ` and its ${kids.get(r.id)?.length ?? 0} subtasks` : '';
    if (await confirm({ title: `Delete “${r.name}”${n}?`, description: 'Dependencies and progress history for these tasks are removed too.', confirmLabel: 'Delete', danger: true })) del.mutate(r.id);
  };

  // keyboard-accessible structure edits
  const indent = (r: TaskRow) => {
    const sibs = kids.get(r.parent_id ?? null) ?? [];
    const i = sibs.findIndex((s) => s.id === r.id);
    if (i <= 0) return;
    const newParent = sibs[i - 1];
    move.mutate({ id: r.id, body: { parent_id: newParent.id, sort_order: kids.get(newParent.id)?.length ?? 0 } });
  };
  const outdent = (r: TaskRow) => {
    if (r.parent_id == null) return;
    const parent = byId.get(r.parent_id);
    if (!parent) return;
    const sibs = kids.get(parent.parent_id ?? null) ?? [];
    move.mutate({ id: r.id, body: { parent_id: parent.parent_id, sort_order: sibs.findIndex((s) => s.id === parent.id) + 1 } });
  };
  const shift = (r: TaskRow, dir: -1 | 1) => {
    const sibs = kids.get(r.parent_id ?? null) ?? [];
    const i = sibs.findIndex((s) => s.id === r.id);
    const j = i + dir;
    if (j < 0 || j >= sibs.length) return;
    move.mutate({ id: r.id, body: { parent_id: r.parent_id, sort_order: j } });
  };

  // drag & drop
  const onDragOver = (e: DragEvent, r: TaskRow) => {
    if (!drag) return;
    e.preventDefault();
    const rect = (e.currentTarget as HTMLElement).getBoundingClientRect();
    const y = (e.clientY - rect.top) / rect.height;
    const pos: DropPosition = r.is_milestone ? (y < 0.5 ? 'before' : 'after') : y < 0.28 ? 'before' : y > 0.72 ? 'after' : 'inside';
    const valid = computeMove(ordered, drag.id, r, pos) != null;
    e.dataTransfer.dropEffect = valid ? 'move' : 'none';
    if (drag.over !== r.id || drag.pos !== pos) setDrag({ ...drag, over: valid ? r.id : null, pos: valid ? pos : null });
  };
  const onDrop = (e: DragEvent, r: TaskRow) => {
    e.preventDefault();
    if (drag?.pos && drag.over === r.id) {
      const body = computeMove(ordered, drag.id, r, drag.pos);
      if (body) move.mutate({ id: drag.id, body });
    }
    setDrag(null);
  };

  if (loading) return <div className="pf-card overflow-hidden"><SkeletonTable rows={10} cols={8} /></div>;

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <Input className="w-60" leftIcon={<Search className="h-4 w-4" />} placeholder="Filter tasks…" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Filter tasks" />
        <Button size="sm" variant="ghost" leftIcon={allCollapsed ? <ChevronsUpDown className="h-4 w-4" /> : <ChevronsDownUp className="h-4 w-4" />}
          onClick={() => setCollapsed(allCollapsed ? new Set() : new Set(parents))} disabled={!parents.length}>
          {allCollapsed ? 'Expand all' : 'Collapse all'}
        </Button>
        <span className="text-xs text-muted">{ordered.length} tasks · {ordered.filter((r) => !r.has_children && !r.is_milestone).length} work items · {ordered.filter((r) => r.is_milestone).length} milestones</span>
        {admin && (
          <Button size="sm" variant="primary" className="ml-auto" leftIcon={<Plus className="h-4 w-4" />} onClick={() => { newRef.current?.focus(); newRef.current?.scrollIntoView({ block: 'center', behavior: 'smooth' }); }}>
            Add task
          </Button>
        )}
      </div>

      <div className="pf-card overflow-hidden">
        <div className="overflow-x-auto">
          <div className="min-w-[1250px]" role="treegrid" aria-label={`${project.name} plan`} aria-rowcount={shown.length}>
            <div className={cn(GRID, 'h-9 border-b border-border/70 bg-surface text-[0.6875rem] font-semibold uppercase tracking-[0.06em] text-muted')} role="row">
              <span />
              <span role="columnheader">WBS</span>
              <span role="columnheader">Task</span>
              <span role="columnheader">Assignee</span>
              <span role="columnheader" className="pr-2 text-right">Alloc</span>
              <span role="columnheader" className="pr-2 text-right">Effort</span>
              <span role="columnheader">Start</span>
              <span role="columnheader">End</span>
              <span role="columnheader">Progress</span>
              <span role="columnheader">Status</span>
              <span role="columnheader">Priority</span>
              <span role="columnheader" className="sr-only">Flags</span>
              <span />
            </div>

            {!shown.length && (
              <EmptyState compact illustration={q ? 'search' : 'route'} title={q ? 'No tasks match' : 'No tasks yet'}
                description={q ? 'Try another filter.' : admin ? 'Type a task name below and press Enter to start the plan.' : 'This project has no tasks yet.'} />
            )}

              {shown.map((r) => {
                const isParent = r.has_children;
                const isOpen = !collapsed.has(r.id) || !!q;
                const dropping = drag?.over === r.id ? drag.pos : null;
                return (
                  <div
                    key={r.id}
                    style={{ opacity: drag?.id === r.id ? 0.45 : 1 }}
                    role="row"
                    aria-level={r.depth + 1}
                    aria-expanded={isParent ? isOpen : undefined}
                    tabIndex={0}
                    draggable={admin}
                    onDragStart={(ev) => { ev.dataTransfer.effectAllowed = 'move'; ev.dataTransfer.setData('text/plain', String(r.id)); setDrag({ id: r.id, over: null, pos: null }); }}
                    onDragEnd={() => setDrag(null)}
                    onDragOver={(e) => onDragOver(e, r)}
                    onDrop={(e) => onDrop(e, r)}
                    onKeyDown={(e) => {
                      if (e.target !== e.currentTarget) return;
                      if (e.key === 'Enter') onOpenTask(r.id);
                      if (e.key === 'ArrowRight' && isParent && !isOpen) toggle(r.id);
                      if (e.key === 'ArrowLeft' && isParent && isOpen) toggle(r.id);
                      if (e.key === 'ArrowDown') { e.preventDefault(); (e.currentTarget.nextElementSibling as HTMLElement | null)?.focus(); }
                      if (e.key === 'ArrowUp') { e.preventDefault(); (e.currentTarget.previousElementSibling as HTMLElement | null)?.focus(); }
                      if (admin && e.altKey && e.shiftKey && e.key === 'ArrowRight') indent(r);
                      if (admin && e.altKey && e.shiftKey && e.key === 'ArrowLeft') outdent(r);
                    }}
                    onClick={(e) => {
                      // a double-click renames inline, so wait a beat before opening the drawer
                      if (clickTimer.current) window.clearTimeout(clickTimer.current);
                      if (e.detail > 1) return;
                      clickTimer.current = window.setTimeout(() => onOpenTask(r.id), admin ? 220 : 0);
                    }}
                    className={cn(
                      GRID,
                      'group relative h-[var(--row-h)] cursor-pointer border-b border-border/40 text-sm outline-none transition-colors hover:bg-surface-2/50 focus-visible:bg-accent/[0.07] focus-visible:ring-1 focus-visible:ring-inset focus-visible:ring-accent/60',
                      isParent && 'font-medium',
                      dropping === 'inside' && 'bg-accent/10 ring-1 ring-inset ring-accent',
                    )}
                  >
                    {dropping === 'before' && <span className="pointer-events-none absolute inset-x-0 top-0 z-10 h-0.5 bg-accent" style={{ marginLeft: 80 + r.depth * 18 }} />}
                    {dropping === 'after' && <span className="pointer-events-none absolute inset-x-0 bottom-0 z-10 h-0.5 bg-accent" style={{ marginLeft: 80 + r.depth * 18 }} />}

                    <span className={cn('flex justify-center text-muted/50', admin ? 'cursor-grab opacity-0 group-hover:opacity-100' : 'invisible')} aria-hidden>
                      <GripVertical className="h-4 w-4" />
                    </span>
                    <span className="font-mono text-[0.6875rem] text-muted">{wbs.get(r.id)}</span>

                    {/* name */}
                    <span className="flex min-w-0 items-center gap-1 pr-2" style={{ paddingLeft: r.depth * 18 }}>
                      {isParent ? (
                        <button type="button" className="flex h-5 w-5 shrink-0 items-center justify-center rounded text-muted hover:bg-surface-2 hover:text-text"
                          aria-label={isOpen ? 'Collapse' : 'Expand'} onClick={(e) => { e.stopPropagation(); toggle(r.id); }}>
                          {isOpen ? <ChevronDown className="h-4 w-4" /> : <ChevronRight className="h-4 w-4" />}
                        </button>
                      ) : <span className="w-5 shrink-0" />}
                      {r.is_milestone ? <Diamond className="h-3.5 w-3.5 shrink-0 text-accent-2" fill="currentColor" />
                        : isParent ? <ListTree className="h-3.5 w-3.5 shrink-0 text-muted" />
                        : <span className="h-2.5 w-2.5 shrink-0 rounded-sm" style={{ background: r.color ?? project.color }} />}
                      <EditableText value={r.name} disabled={!admin} ariaLabel="Task name" className="ml-1 min-w-0 flex-1" onCommit={(name) => patch(r.id, { name })} />
                      {r.sequential_children && isParent && <Tooltip content="Children run in sequence"><CornerDownRight className="h-3.5 w-3.5 shrink-0 text-muted" /></Tooltip>}
                    </span>

                    {/* assignee */}
                    <span className="min-w-0 pr-2">
                      <CellSelect
                        ariaLabel={`Assignee for ${r.name}`}
                        value={r.assignee_id == null ? '' : String(r.assignee_id)}
                        options={peopleOptions}
                        disabled={!admin}
                        onChange={(v) => patch(r.id, { assignee_id: v ? Number(v) : null })}
                        render={<span className={cn('flex min-w-0 items-center gap-1 rounded px-1 py-0.5', admin && 'group-hover:bg-surface-2/0 hover:bg-surface-2')}><AssigneeChip row={r} personById={personById} />{admin && <ChevronDown className="h-3 w-3 shrink-0 text-muted opacity-0 group-hover:opacity-100" />}</span>}
                      />
                    </span>

                    {/* allocation / duration */}
                    <span className="pr-2">
                      {isParent || r.is_milestone ? <span className="block text-right text-muted/60">—</span> : (
                        <EditableNumber value={r.allocation_pct} min={1} max={100} suffix="%" disabled={!admin} ariaLabel="Allocation %" className={cn(r.allocation_pct < 100 ? 'text-warning' : 'text-muted')} onCommit={(v) => patch(r.id, { allocation_pct: v })} />
                      )}
                    </span>
                    <span className="pr-2">
                      {isParent ? <span className="block text-right text-xs text-muted tabular-nums">{r.computed_start && r.computed_end ? '' : '—'}</span>
                        : r.is_milestone ? <span className="block text-right text-xs text-muted">0d</span>
                        : <EditableNumber value={r.duration_days} min={0.5} step={0.5} suffix="d" disabled={!admin} ariaLabel="Effort in working days" onCommit={(v) => patch(r.id, { duration_days: v })} />}
                    </span>

                    <span className={cn('flex items-center gap-1 tabular-nums text-xs', r.pinned_start ? 'text-accent' : 'text-muted')}>
                      {r.pinned_start && <Pin className="h-3 w-3" />}{formatShort(r.computed_start)}
                    </span>
                    <span className={cn('flex items-center gap-1 tabular-nums text-xs', r.pinned_end ? 'text-accent' : 'text-text/80')}>
                      {r.pinned_end && <Pin className="h-3 w-3" />}{formatShort(r.computed_end)}
                    </span>

                    <span className="pr-3">
                      <Tooltip content={`Actual ${Math.round(r.percent)}% · planned ${Math.round(r.planned_percent)}%`}>
                        <span className="block"><ProgressBar value={r.percent} planned={r.planned_percent} showLabel tone={r.percent - r.planned_percent < -15 ? 'danger' : r.percent - r.planned_percent < -5 ? 'warning' : 'auto'} /></span>
                      </Tooltip>
                    </span>

                    <span>
                      <CellSelect ariaLabel={`Status of ${r.name}`} value={r.status} options={STATUS_OPTIONS} disabled={!admin || isParent}
                        onChange={(v) => patch(r.id, { status: v as TaskStatus })}
                        render={<Badge tone={STATUS_TONE[displayStatus(r)]} dot>{STATUS_LABEL[displayStatus(r)]}</Badge>} />
                    </span>
                    <span>
                      <CellSelect ariaLabel={`Priority of ${r.name}`} value={r.priority} options={PRIORITY_OPTIONS} disabled={!admin}
                        onChange={(v) => patch(r.id, { priority: v as Priority })}
                        render={<Badge tone={PRIORITY_TONE[r.priority]}>{PRIORITY_LABEL[r.priority]}</Badge>} />
                    </span>

                    <span className="flex items-center gap-1">
                      {r.is_critical && <Tooltip content="On the critical path"><Flame className="h-3.5 w-3.5 text-danger" /></Tooltip>}
                      {r.conflict && <Tooltip content={r.conflict}><AlertTriangle className="h-3.5 w-3.5 text-warning" /></Tooltip>}
                    </span>

                    <span className="flex justify-center" onClick={(e) => e.stopPropagation()}>
                      <Menu
                        trigger={(p) => <IconButton {...p} label={`Actions for ${r.name}`} size="xs" className="opacity-0 focus:opacity-100 group-hover:opacity-100"><MoreHorizontal className="h-4 w-4" /></IconButton>}
                        items={[
                          { label: 'Open details', icon: <PanelRightOpen />, onSelect: () => onOpenTask(r.id) },
                          ...(admin ? [
                            ...(!r.is_milestone ? [{ label: 'Add subtask', icon: <Plus />, onSelect: () => addTask(r.id, 'New subtask') }] : []),
                            { label: 'Add task below', icon: <CornerDownRight />, onSelect: () => addTask(r.parent_id, 'New task') },
                            'separator' as const,
                            { label: 'Indent', icon: <IndentIncrease />, onSelect: () => indent(r), shortcut: '⇧⌥→' },
                            { label: 'Outdent', icon: <IndentDecrease />, onSelect: () => outdent(r), disabled: r.parent_id == null, shortcut: '⇧⌥←' },
                            { label: 'Move up', icon: <ArrowUpToLine />, onSelect: () => shift(r, -1) },
                            { label: 'Move down', icon: <ArrowDownToLine />, onSelect: () => shift(r, 1) },
                            'separator' as const,
                            { label: 'Delete', icon: <Trash2 />, danger: true, onSelect: () => remove(r) },
                          ] : []),
                        ]}
                      />
                    </span>
                  </div>
                );
              })}

            {admin && (
              <form
                className={cn(GRID, 'h-[var(--row-h)] text-sm')}
                onSubmit={(e) => {
                  e.preventDefault();
                  const name = newName.trim();
                  if (!name) return;
                  addTask(null, name, false);
                  setNewName('');
                }}
              >
                <span className="flex justify-center text-muted"><Plus className="h-4 w-4" /></span>
                <span />
                <input
                  ref={newRef}
                  value={newName}
                  onChange={(e) => setNewName(e.target.value)}
                  placeholder="Add a task… (Enter)"
                  aria-label="New task name"
                  className="col-span-3 h-7 rounded-md border border-transparent bg-transparent px-2 text-sm placeholder:text-muted/70 hover:border-border focus:border-accent focus:outline-none"
                />
              </form>
            )}
          </div>
        </div>
      </div>
      {admin && <p className="text-xs text-muted">Drag rows to reorder — drop on the middle of a row to nest under it. Double-click a name to rename; click effort, allocation, assignee, status or priority to edit.</p>}
    </div>
  );
}
