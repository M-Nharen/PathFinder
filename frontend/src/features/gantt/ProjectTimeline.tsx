import { CalendarCheck, ChevronsDownUp, ChevronsUpDown, Flame, Info } from 'lucide-react';
import { useMemo, useState } from 'react';
import type { GanttResponse, ID, Person, Project } from '@/api/types';
import { ErrorState } from '@/components/ErrorState';
import { Button, Card, EmptyState, Segmented, Skeleton, Switch, Tooltip, confirm } from '@/components/ui';
import { useCan } from '@/lib/permissions';
import { useCreateDependency, useDeleteDependency, useUpdateTask } from '../projects/hooks';
import { orderTree, visibleRows } from '../projects/tree';
import { Gantt, type GanttDep, type GanttRow } from './Gantt';
import { ZOOMS, type Zoom } from './scale';

const ZOOM_KEY = 'pf-gantt-zoom';

export function ProjectTimeline({ project, gantt, loading, error, onRetry, personById, onOpenTask }: {
  project: Project; gantt: GanttResponse | undefined; loading: boolean; error: unknown; onRetry: () => void;
  personById: Map<number, Person>; onOpenTask: (id: ID) => void;
}) {
  const admin = useCan()('edit');
  const [zoom, setZoomState] = useState<Zoom>(() => (localStorage.getItem(ZOOM_KEY) as Zoom) || 'week');
  const setZoom = (z: Zoom) => { setZoomState(z); localStorage.setItem(ZOOM_KEY, z); };
  const [critical, setCritical] = useState(false);
  const [collapsed, setCollapsed] = useState<Set<ID>>(() => new Set());
  const [todaySignal, setTodaySignal] = useState(0);

  const update = useUpdateTask(project.id);
  const link = useCreateDependency(project.id);
  const unlink = useDeleteDependency(project.id);

  const ordered = useMemo(() => orderTree(gantt?.tasks ?? []), [gantt?.tasks]);
  const criticalIds = useMemo(() => new Set(gantt?.critical_ids ?? ordered.filter((t) => t.is_critical).map((t) => t.id)), [gantt?.critical_ids, ordered]);

  const rows: GanttRow[] = useMemo(() => visibleRows(ordered, collapsed).map((t) => {
    const aid = t.assignee_id ?? t.effective_assignee_id;
    const p = aid != null ? personById.get(aid) : undefined;
    return {
      id: t.id,
      name: t.name,
      depth: t.depth,
      start: t.computed_start,
      end: t.computed_end,
      percent: t.percent,
      plannedPercent: t.planned_percent,
      isSummary: t.has_children,
      isMilestone: t.is_milestone,
      isCritical: criticalIds.has(t.id) || t.is_critical,
      color: t.color ?? project.color,
      conflict: t.conflict,
      pinnedStart: t.pinned_start,
      pinnedEnd: t.pinned_end,
      slackDays: t.slack_days,
      status: t.status,
      assignee: p ? { name: p.name, color: p.color, inherited: t.assignee_id == null } : null,
    };
  }), [ordered, collapsed, personById, criticalIds, project.color]);

  const holidays = useMemo(() => new Map((gantt?.holidays ?? []).map((h) => [h.date, h.name])), [gantt?.holidays]);
  const parents = ordered.filter((t) => t.has_children).map((t) => t.id);
  const allCollapsed = parents.length > 0 && parents.every((id) => collapsed.has(id));
  const conflicts = ordered.filter((t) => t.conflict).length;

  if (error) return <Card><ErrorState error={error} onRetry={onRetry} /></Card>;
  if (loading || !gantt) return <Skeleton className="h-[60vh]" rounded="lg" />;
  if (!ordered.length) return <Card><EmptyState illustration="calendar" title="Nothing to show yet" description="Add tasks on the Plan tab and they'll be scheduled here automatically." /></Card>;

  const onDependencyClick = admin
    ? async (d: GanttDep) => {
        const a = ordered.find((t) => t.id === d.predecessor_id)?.name;
        const b = ordered.find((t) => t.id === d.successor_id)?.name;
        if (await confirm({ title: 'Remove dependency?', description: `${d.type}: “${a}” → “${b}”. Dates will be recalculated.`, confirmLabel: 'Remove', danger: true })) unlink.mutate(d.id);
      }
    : undefined;

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-3">
        <Segmented items={ZOOMS.map((z) => ({ value: z.value, label: z.label }))} value={zoom} onChange={setZoom} />
        <Button size="sm" variant="secondary" leftIcon={<CalendarCheck className="h-4 w-4" />} onClick={() => setTodaySignal((n) => n + 1)}>Today</Button>
        <Button size="sm" variant="ghost" leftIcon={allCollapsed ? <ChevronsUpDown className="h-4 w-4" /> : <ChevronsDownUp className="h-4 w-4" />}
          onClick={() => setCollapsed(allCollapsed ? new Set() : new Set(parents))}>{allCollapsed ? 'Expand all' : 'Collapse all'}</Button>
        <div className="flex items-center gap-2 rounded-lg border border-border/70 px-3 py-1">
          <Flame className="h-4 w-4 text-danger" />
          <Switch checked={critical} onChange={setCritical} label="Critical path" />
        </div>
        {conflicts > 0 && <span className="text-xs text-warning">{conflicts} conflict{conflicts === 1 ? '' : 's'}</span>}
        <div className="ml-auto flex items-center gap-4 text-xs text-muted">
          <Legend swatch={<span className="h-2.5 w-5 rounded-sm" style={{ background: project.color }} />} label="Progress" />
          <Legend swatch={<span className="h-2.5 w-5 rounded-sm border border-dashed" style={{ borderColor: project.color }} />} label="Pinned" />
          <Legend swatch={<span className="h-2.5 w-2.5 rotate-45 rounded-[2px] bg-accent-2" />} label="Milestone" />
          <Legend swatch={<span className="h-2.5 w-3 bg-weekend ring-1 ring-border" />} label="Weekend" />
          <Legend swatch={<span className="h-2.5 w-3 bg-holiday/40" />} label="Holiday" />
          {admin && (
            <Tooltip content="Drag a bar to move it, drag its edges to resize (writes pinned dates). Hover a bar and drag a round handle onto another task to link: right handle = finish→start, left = start→start. Click an arrow to remove it.">
              <span className="flex cursor-help items-center gap-1 text-accent"><Info className="h-3.5 w-3.5" />Editing</span>
            </Tooltip>
          )}
        </div>
      </div>

      <Gantt
        rows={rows}
        dependencies={gantt.dependencies}
        zoom={zoom}
        range={gantt.range}
        holidays={holidays}
        showCritical={critical}
        editable={admin}
        collapsed={collapsed}
        onToggle={(id) => setCollapsed((s) => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n; })}
        onOpen={onOpenTask}
        onReschedule={(id, patch) => update.mutate({ id, patch })}
        onLink={(pred, succ, type) => link.mutate({ predecessor_id: pred, successor_id: succ, type, lag_days: 0 })}
        onDependencyClick={onDependencyClick}
        scrollToTodaySignal={todaySignal}
        ariaLabel={`${project.name} timeline`}
      />
    </div>
  );
}

function Legend({ swatch, label }: { swatch: React.ReactNode; label: string }) {
  return <span className="hidden items-center gap-1.5 lg:flex">{swatch}{label}</span>;
}
