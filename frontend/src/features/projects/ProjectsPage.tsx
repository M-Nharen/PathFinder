import { LayoutGrid, List, Plus, Search } from 'lucide-react';
import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import type { ProjectStatus } from '@/api/types';
import { ErrorState } from '@/components/ErrorState';
import { Page, PageHeader } from '@/components/PageHeader';
import {
  AvatarGroup, Badge, Button, DataTable, EmptyState, HealthPill, Input, ProgressBar, Segmented, SkeletonCard, type Column,
} from '@/components/ui';
import { useCan } from '@/lib/permissions';
import { formatDate } from '@/lib/dates';
import { PROJECT_STATUS_LABEL, PROJECT_STATUS_TONE, signedPts } from '@/lib/format';
import { useLookups } from '@/lib/useSettings';
import type { Person } from '@/api/types';
import { useProjects, type ProjectView } from './hooks';
import { ProjectCard } from './ProjectCard';
import { ProjectFormModal } from './ProjectFormModal';

type StatusFilter = 'open' | 'all' | ProjectStatus;
const FILTERS: { value: StatusFilter; label: string }[] = [
  { value: 'open', label: 'Open' },
  { value: 'active', label: 'Active' },
  { value: 'planning', label: 'Planning' },
  { value: 'on_hold', label: 'On hold' },
  { value: 'done', label: 'Done' },
  { value: 'all', label: 'All' },
];

const VIEW_KEY = 'pf-projects-view';

export function ProjectsPage() {
  const can = useCan();
  const navigate = useNavigate();
  const { data, isLoading, error, refetch } = useProjects();
  const { personById } = useLookups();
  const [q, setQ] = useState('');
  const [status, setStatus] = useState<StatusFilter>('open');
  const [view, setView] = useState<'grid' | 'list'>(() => (localStorage.getItem(VIEW_KEY) as 'grid' | 'list') || 'grid');
  const [creating, setCreating] = useState(false);

  const filtered = useMemo(() => {
    const term = q.trim().toLowerCase();
    return (data ?? []).filter((p) => {
      if (status === 'open' && (p.status === 'done' || p.status === 'archived')) return false;
      if (status !== 'open' && status !== 'all' && p.status !== status) return false;
      return !term || p.name.toLowerCase().includes(term) || p.code.toLowerCase().includes(term);
    });
  }, [data, q, status]);

  const changeView = (v: 'grid' | 'list') => { setView(v); localStorage.setItem(VIEW_KEY, v); };

  const columns: Column<ProjectView>[] = [
    {
      key: 'name', header: 'Project', sort: (p) => p.name, cell: (p) => (
        <div className="flex items-center gap-3">
          <span className="h-8 w-1 rounded-full" style={{ background: p.color }} />
          <div className="min-w-0">
            <div className="truncate font-medium text-text">{p.name}</div>
            <div className="font-mono text-[0.6875rem] text-muted">{p.code}</div>
          </div>
        </div>
      ),
    },
    { key: 'status', header: 'Status', sort: (p) => p.status, cell: (p) => <Badge tone={PROJECT_STATUS_TONE[p.status]}>{PROJECT_STATUS_LABEL[p.status]}</Badge> },
    { key: 'progress', header: 'Progress', width: 200, sort: (p) => p.percent ?? 0, cell: (p) => <ProgressBar value={p.percent ?? 0} planned={p.planned_percent} showLabel color={p.color} /> },
    { key: 'health', header: 'Health', sort: (p) => p.variance, cell: (p) => <div className="flex items-center gap-2">{p.health && <HealthPill health={p.health} />}<span className="text-xs tabular-nums text-muted">{signedPts(p.variance, 0)}</span></div> },
    { key: 'start', header: 'Start', sort: (p) => p.start_date, cell: (p) => <span className="tabular-nums text-muted">{formatDate(p.start_date)}</span> },
    { key: 'end', header: 'Finish', sort: (p) => p.computed_end ?? '', cell: (p) => <span className="tabular-nums">{formatDate(p.computed_end)}</span> },
    { key: 'team', header: 'Team', cell: (p) => <AvatarGroup people={p.memberIds.map((id) => personById.get(id)).filter(Boolean) as Person[]} max={5} /> },
  ];

  return (
    <Page>
      <PageHeader
        title="Projects"
        description="Every plan in one place — progress against schedule, health and who is involved."
        actions={can('create') && <Button variant="primary" leftIcon={<Plus className="h-4 w-4" />} onClick={() => setCreating(true)}>New project</Button>}
      />

      <div className="mb-5 flex flex-wrap items-center gap-3">
        <Input className="w-64" leftIcon={<Search className="h-4 w-4" />} placeholder="Search projects…" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search projects" />
        <Segmented items={FILTERS} value={status} onChange={setStatus} />
        <div className="ml-auto">
          <Segmented
            items={[{ value: 'grid', label: <LayoutGrid className="h-4 w-4" aria-label="Grid view" /> }, { value: 'list', label: <List className="h-4 w-4" aria-label="List view" /> }]}
            value={view}
            onChange={changeView}
          />
        </div>
      </div>

      {error ? (
        <ErrorState error={error} onRetry={() => refetch()} />
      ) : isLoading ? (
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">{Array.from({ length: 6 }, (_, i) => <SkeletonCard key={i} />)}</div>
      ) : !filtered.length ? (
        <div className="pf-card">
          <EmptyState
            title={data?.length ? 'No projects match' : 'No projects yet'}
            description={data?.length ? 'Try a different search or status filter.' : 'Create your first project to start planning tasks, dependencies and timelines.'}
            illustration={data?.length ? 'search' : 'route'}
            action={!data?.length && can('create') && <Button variant="primary" leftIcon={<Plus className="h-4 w-4" />} onClick={() => setCreating(true)}>New project</Button>}
          />
        </div>
      ) : view === 'grid' ? (
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {filtered.map((p, i) => <ProjectCard key={p.id} project={p} personById={personById} index={i} />)}
        </div>
      ) : (
        <DataTable rows={filtered} columns={columns} rowKey={(p) => p.id} onRowClick={(p) => navigate(`/projects/${p.id}`)} initialSort={{ key: 'name', dir: 'asc' }} />
      )}

      <ProjectFormModal open={creating} onClose={() => setCreating(false)} onSaved={(p) => navigate(`/projects/${p.id}`)} />
    </Page>
  );
}
