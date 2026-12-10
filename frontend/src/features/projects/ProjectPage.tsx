import { AlertTriangle, BarChart3, CalendarRange, Columns3, ListTree, MoreHorizontal, Pencil, RefreshCw, Trash2 } from 'lucide-react';
import { useCallback, useState } from 'react';
import { useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import { projectsApi, type ID } from '@/api';
import { ErrorState } from '@/components/ErrorState';
import { Page } from '@/components/PageHeader';
import {
  Badge, Button, Card, HealthPill, IconButton, Menu, ProgressRing, Skeleton, Tabs, Tooltip, confirm, toast,
} from '@/components/ui';
import { useCrumb } from '@/layout/useCrumb';
import { cn } from '@/lib/cn';
import { formatDate, formatRange } from '@/lib/dates';
import { PROJECT_STATUS_LABEL, PROJECT_STATUS_TONE, signedPts } from '@/lib/format';
import { useCan } from '@/lib/permissions';
import { useDocumentTitle } from '@/lib/useDocumentTitle';
import { useLookups } from '@/lib/useSettings';
import { ProjectTimeline } from '../gantt';
import { TaskDrawer } from '../tasks/TaskDrawer';
import { BoardTab } from './BoardTab';
import { invalidatePlanning, useDeleteProject, useGanttData, useProject, useProjectTasks } from './hooks';
import { PlanTab } from './PlanTab';
import { ProjectFormModal } from './ProjectFormModal';
import { ReportTab } from './ReportTab';

type Tab = 'plan' | 'timeline' | 'board' | 'report';
const TABS: Tab[] = ['plan', 'timeline', 'board', 'report'];

export function ProjectPage() {
  const params = useParams();
  const projectId = Number(params.projectId);
  const sub = (params['*'] ?? '').split('/')[0] as Tab;
  const tab: Tab = TABS.includes(sub) ? sub : 'plan';
  const navigate = useNavigate();
  const [search, setSearch] = useSearchParams();
  const qc = useQueryClient();
  const can = useCan();
  const admin = can('edit');

  const projectQ = useProject(projectId);
  const tasksQ = useProjectTasks(projectId);
  const ganttQ = useGanttData(projectId);
  const { personById, people } = useLookups();
  const delProject = useDeleteProject();
  const [editing, setEditing] = useState(false);
  const [rescheduling, setRescheduling] = useState(false);

  const project = projectQ.data;
  useCrumb(project?.name);
  useDocumentTitle(project?.name);

  const taskParam = search.get('task');
  const openTaskId = taskParam ? Number(taskParam) : null;
  const openTask = useCallback((id: ID) => setSearch((s) => { const n = new URLSearchParams(s); n.set('task', String(id)); return n; }), [setSearch]);
  const closeTask = useCallback(() => setSearch((s) => { const n = new URLSearchParams(s); n.delete('task'); return n; }, { replace: true }), [setSearch]);
  const goTab = (t: Tab) => navigate({ pathname: `/projects/${projectId}${t === 'plan' ? '' : `/${t}`}`, search: search.toString() });

  if (projectQ.error) {
    return <Page><Card><ErrorState title="Couldn't load this project" error={projectQ.error} onRetry={() => projectQ.refetch()} /></Card></Page>;
  }

  const rows = tasksQ.data;
  const conflicts = (rows ?? []).filter((r) => r.conflict).length;

  const reschedule = async () => {
    setRescheduling(true);
    try {
      const r = await projectsApi.reschedule(projectId);
      invalidatePlanning(qc, projectId);
      const n = (r as { conflicts?: unknown[] })?.conflicts?.length ?? 0;
      toast.success('Schedule recalculated', { description: n ? `${n} conflict${n === 1 ? '' : 's'} need attention` : undefined });
    } catch (e) { toast.fromError(e); } finally { setRescheduling(false); }
  };

  const removeProject = async () => {
    if (!project) return;
    if (await confirm({ title: `Delete “${project.name}”?`, description: 'All tasks, dependencies and progress history in this project are permanently deleted.', confirmLabel: 'Delete project', danger: true })) {
      delProject.mutate(project.id, { onSuccess: () => navigate('/projects') });
    }
  };

  return (
    <Page wide={tab === 'timeline' || tab === 'plan'}>
      {/* header */}
      <div className="mb-5 flex flex-wrap items-start gap-5">
        {project ? (
          <ProgressRing value={project.percent ?? 0} planned={project.planned_percent} size={68} stroke={6} color={project.color}
            label={<span className="text-sm font-semibold tabular-nums">{Math.round(project.percent ?? 0)}%</span>} />
        ) : <Skeleton className="h-[68px] w-[68px]" rounded="full" />}
        <div className="min-w-0 flex-1">
          {project ? (
            <>
              <div className="mb-1 flex flex-wrap items-center gap-2">
                <span className="rounded px-1.5 py-0.5 font-mono text-[0.6875rem] font-semibold" style={{ background: `${project.color}22`, color: project.color }}>{project.code}</span>
                <Badge tone={PROJECT_STATUS_TONE[project.status]}>{PROJECT_STATUS_LABEL[project.status]}</Badge>
                {project.health && <HealthPill health={project.health} />}
                <span className={cn('text-xs tabular-nums', project.variance < -5 ? 'text-warning' : 'text-muted')}>{signedPts(project.variance)} vs plan</span>
                {conflicts > 0 && (
                  <Tooltip content="Tasks whose pinned dates can't be honoured">
                    <Badge tone="warning" icon={<AlertTriangle className="h-3 w-3" />}>{conflicts} conflict{conflicts === 1 ? '' : 's'}</Badge>
                  </Tooltip>
                )}
              </div>
              <h1 className="truncate text-[1.5rem] font-semibold leading-tight tracking-[-0.02em]">{project.name}</h1>
              <p className="mt-1 text-sm text-muted">
                {formatRange(project.start_date, project.computed_end)}
                {project.target_end_date && <> · target <span className={cn(project.computed_end && project.computed_end > project.target_end_date && 'text-danger')}>{formatDate(project.target_end_date)}</span></>}
                {project.description && <> · {project.description}</>}
              </p>
            </>
          ) : <><Skeleton className="h-4 w-40" /><Skeleton className="mt-2 h-7 w-72" /><Skeleton className="mt-2 h-4 w-96" /></>}
        </div>
        {admin && project && (
          <div className="flex items-center gap-2">
            <Button size="sm" variant="secondary" leftIcon={<RefreshCw className={cn('h-4 w-4', rescheduling && 'animate-spin')} />} onClick={reschedule} disabled={rescheduling}>Reschedule</Button>
            <Button size="sm" variant="secondary" leftIcon={<Pencil className="h-4 w-4" />} onClick={() => setEditing(true)}>Edit</Button>
            <Menu
              trigger={(p) => <IconButton {...p} label="More project actions" variant="secondary"><MoreHorizontal className="h-4 w-4" /></IconButton>}
              items={[{ label: 'Delete project', icon: <Trash2 />, danger: true, onSelect: removeProject }]}
            />
          </div>
        )}
      </div>

      <Tabs<Tab>
        className="mb-5"
        value={tab}
        onChange={goTab}
        items={[
          { value: 'plan', label: 'Plan', icon: <ListTree className="h-4 w-4" />, count: rows?.length },
          { value: 'timeline', label: 'Timeline', icon: <CalendarRange className="h-4 w-4" /> },
          { value: 'board', label: 'Board', icon: <Columns3 className="h-4 w-4" /> },
          { value: 'report', label: 'Report', icon: <BarChart3 className="h-4 w-4" /> },
        ]}
      />

      {tasksQ.error ? (
        <Card><ErrorState error={tasksQ.error} onRetry={() => tasksQ.refetch()} /></Card>
      ) : !project ? (
        <Skeleton className="h-96" rounded="lg" />
      ) : tab === 'plan' ? (
        <PlanTab project={project} rows={rows} loading={tasksQ.isLoading} personById={personById} people={people} onOpenTask={openTask} />
      ) : tab === 'timeline' ? (
        <ProjectTimeline project={project} gantt={ganttQ.data} loading={ganttQ.isLoading} error={ganttQ.error} onRetry={() => ganttQ.refetch()} personById={personById} onOpenTask={openTask} />
      ) : tab === 'board' ? (
        <BoardTab project={project} rows={rows} loading={tasksQ.isLoading} personById={personById} onOpenTask={openTask} />
      ) : (
        <ReportTab project={project} onOpenTask={openTask} />
      )}

      <TaskDrawer
        projectId={projectId}
        taskId={openTaskId}
        rows={rows ?? []}
        dependencies={ganttQ.data?.dependencies ?? []}
        personById={personById}
        people={people}
        onClose={closeTask}
        onOpenTask={openTask}
      />
      <ProjectFormModal open={editing} onClose={() => setEditing(false)} project={project} />
    </Page>
  );
}
