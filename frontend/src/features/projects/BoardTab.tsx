import { AlertTriangle, Diamond, Flame } from 'lucide-react';
import { useMemo, useState } from 'react';
import type { ID, Person, Project, TaskRow, TaskStatus } from '@/api/types';
import { Badge, ProgressBar, Skeleton } from '@/components/ui';
import { cn } from '@/lib/cn';
import { formatShort, todayISO } from '@/lib/dates';
import { PRIORITY_LABEL, PRIORITY_TONE, STATUS_LABEL } from '@/lib/format';
import { useCan } from '@/lib/permissions';
import { AssigneeChip, STATUSES, STATUS_COLOR } from '../tasks/bits';
import { useUpdateTask } from './hooks';
import { ancestors, orderTree } from './tree';

export function BoardTab({ project, rows, loading, personById, onOpenTask }: {
  project: Project; rows: TaskRow[] | undefined; loading: boolean; personById: Map<number, Person>; onOpenTask: (id: ID) => void;
}) {
  const admin = useCan()('edit');
  const update = useUpdateTask(project.id);
  const [dragId, setDragId] = useState<ID | null>(null);
  const [over, setOver] = useState<TaskStatus | null>(null);
  const [assignee, setAssignee] = useState<ID | 'all'>('all');
  const today = todayISO();

  const ordered = useMemo(() => orderTree(rows ?? []), [rows]);
  const byId = useMemo(() => new Map(ordered.map((r) => [r.id, r])), [ordered]);
  const leaves = ordered.filter((r) => !r.has_children && (assignee === 'all' || r.effective_assignee_id === assignee));
  const assignees = useMemo(() => {
    const ids = new Set(ordered.filter((r) => !r.has_children && r.effective_assignee_id != null).map((r) => r.effective_assignee_id!));
    return [...ids].map((id) => personById.get(id)).filter(Boolean) as Person[];
  }, [ordered, personById]);

  const drop = (status: TaskStatus) => {
    if (dragId != null) {
      const t = byId.get(dragId);
      if (t && t.status !== status) update.mutate({ id: dragId, patch: { status }, silent: true });
    }
    setDragId(null);
    setOver(null);
  };

  if (loading) return <div className="grid gap-4 md:grid-cols-4">{STATUSES.map((s) => <Skeleton key={s} className="h-80" rounded="lg" />)}</div>;

  return (
    <div className="space-y-3">
      {assignees.length > 0 && (
        <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Filter by assignee">
          <span className="pf-label mr-1">Assignee</span>
          <FilterChip active={assignee === 'all'} onClick={() => setAssignee('all')}>Everyone</FilterChip>
          {assignees.map((p) => (
            <FilterChip key={p.id} active={assignee === p.id} onClick={() => setAssignee(p.id)}>
              <span className="h-2 w-2 rounded-full" style={{ background: p.color }} />{p.name.split(' ')[0]}
            </FilterChip>
          ))}
        </div>
      )}
      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
        {STATUSES.map((status) => {
          const items = leaves.filter((r) => r.status === status);
          return (
            <section
              key={status}
              aria-label={STATUS_LABEL[status]}
              onDragOver={(e) => { if (dragId != null) { e.preventDefault(); setOver(status); } }}
              onDragLeave={(e) => { if (!e.currentTarget.contains(e.relatedTarget as Node)) setOver(null); }}
              onDrop={(e) => { e.preventDefault(); drop(status); }}
              className={cn('flex min-h-[20rem] flex-col rounded-xl border border-border/60 bg-surface-2/30 transition-colors', over === status && 'border-accent/60 bg-accent/[0.06]')}
            >
              <header className="flex items-center gap-2 px-3.5 py-3">
                <span className="h-2 w-2 rounded-full" style={{ background: STATUS_COLOR[status] }} />
                <h3 className="text-sm font-semibold">{STATUS_LABEL[status]}</h3>
                <span className="rounded-full bg-surface-2 px-1.5 text-[0.6875rem] tabular-nums text-muted">{items.length}</span>
              </header>
              <div className="flex flex-1 flex-col gap-2 px-2.5 pb-3">
                {items.map((r) => {
                  const path = ancestors(byId, r).map((a) => a.name).join(' › ');
                  const late = r.status !== 'done' && r.computed_end != null && r.computed_end < today;
                  return (
                    <article
                      key={r.id}
                      draggable={admin}
                      onDragStart={(e) => { e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', String(r.id)); setDragId(r.id); }}
                      onDragEnd={() => { setDragId(null); setOver(null); }}
                      onClick={() => onOpenTask(r.id)}
                      onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onOpenTask(r.id); } }}
                      tabIndex={0}
                      className={cn(
                        'pf-card cursor-pointer p-3 transition-[transform,box-shadow,border,opacity] hover:-translate-y-px hover:border-accent/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent',
                        dragId === r.id && 'opacity-40',
                      )}
                      style={{ borderLeft: `3px solid ${r.color ?? project.color}` }}
                    >
                      {path && <div className="mb-1 truncate text-[0.6875rem] text-muted">{path}</div>}
                      <div className="flex items-start gap-1.5">
                        {r.is_milestone && <Diamond className="mt-0.5 h-3.5 w-3.5 shrink-0 text-accent-2" fill="currentColor" />}
                        <h4 className="text-sm font-medium leading-snug">{r.name}</h4>
                      </div>
                      {!r.is_milestone && <ProgressBar className="mt-2.5" value={r.percent} planned={r.planned_percent} size="xs" showLabel />}
                      <div className="mt-2.5 flex items-center justify-between gap-2">
                        <AssigneeChip row={r} personById={personById} compact />
                        <div className="flex items-center gap-1.5">
                          {r.is_critical && <Flame className="h-3.5 w-3.5 text-danger" aria-label="Critical" />}
                          {r.conflict && <AlertTriangle className="h-3.5 w-3.5 text-warning" aria-label={r.conflict} />}
                          {r.priority !== 'med' && <Badge tone={PRIORITY_TONE[r.priority]}>{PRIORITY_LABEL[r.priority]}</Badge>}
                          <span className={cn('text-[0.6875rem] tabular-nums', late ? 'font-medium text-danger' : 'text-muted')}>{formatShort(r.computed_end)}</span>
                        </div>
                      </div>
                    </article>
                  );
                })}
                {!items.length && <div className={cn('flex flex-1 items-center justify-center rounded-lg border border-dashed border-border/60 p-6 text-xs text-muted', over === status && 'border-accent/60 text-accent')}>{admin ? 'Drop tasks here' : 'No tasks'}</div>}
              </div>
            </section>
          );
        })}
      </div>
    </div>
  );
}

function FilterChip({ active, onClick, children }: { active: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button type="button" aria-pressed={active} onClick={onClick}
      className={cn('inline-flex h-7 items-center gap-1.5 rounded-full border px-2.5 text-xs transition-colors', active ? 'border-accent/50 bg-accent/12 text-accent' : 'border-border text-muted hover:text-text')}>
      {children}
    </button>
  );
}
