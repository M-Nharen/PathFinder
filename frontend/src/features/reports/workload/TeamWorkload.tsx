import { useQuery } from '@tanstack/react-query';
import { AlertTriangle, CalendarRange, ChevronLeft, ChevronRight, Flame, Gauge, Users } from 'lucide-react';
import { useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { ErrorState, Page, PageHeader } from '@/components';
import { Button, Card, EmptyState, IconButton, Segmented, Select, SkeletonTable, StatCard, Switch } from '@/components/ui';
import { holidaysApi, qk } from '@/api';
import { addDaysISO, mondayOf, todayISO, useLookups } from '@/lib';
import { useWorkload } from '../data';
import { ReportActions } from '../ProjectReport';
import { fmtRange as formatRange } from '../components';
import { HeatmapLegend, isOver, WorkloadHeatmap, type HeatMetric } from './WorkloadHeatmap';
import '../print.css';

type Span = '2w' | '4w' | '8w' | '13w';
const SPAN_DAYS: Record<Span, number> = { '2w': 14, '4w': 28, '8w': 56, '13w': 91 };

/** Route: /reports/workload — SPEC §6 screen 5 (people × days, capacity vs load). */
export function TeamWorkloadPage() {
  const [sp, setSp] = useSearchParams();
  const span = (['2w', '4w', '8w', '13w'] as Span[]).includes(sp.get('span') as Span) ? (sp.get('span') as Span) : '4w';
  const from = /^\d{4}-\d{2}-\d{2}$/.test(sp.get('from') ?? '') ? mondayOf(sp.get('from')!) : mondayOf(todayISO());
  const groupId = sp.get('group') ? Number(sp.get('group')) : null;
  const projectId = sp.get('project') ? Number(sp.get('project')) : null;
  const to = addDaysISO(from, SPAN_DAYS[span] - 1);
  const [metric, setMetric] = useState<HeatMetric>('utilization');
  const [onlyOver, setOnlyOver] = useState(false);
  const [hideWeekends, setHideWeekends] = useState(false);

  const set = (patch: Record<string, string | null>) => {
    const next = new URLSearchParams(sp);
    for (const [k, v] of Object.entries(patch)) (v == null || v === '' ? next.delete(k) : next.set(k, v));
    setSp(next, { replace: true });
  };

  const { people, projects, groups, personById, groupById } = useLookups();
  const q = useWorkload({ from, to, groupId, projectId });

  // Holiday markers for the selected group (holidays are per calendar group).
  const years = useMemo(() => [...new Set([from.slice(0, 4), to.slice(0, 4)])].map(Number), [from, to]);
  const hol = useQuery({
    queryKey: qk.holidays({ group_id: groupId, years }),
    queryFn: async () => (await Promise.all(years.map((year) => holidaysApi.list({ group_id: groupId!, year })))).flat(),
    enabled: groupId != null,
    staleTime: 5 * 60_000,
  });
  const holidays = useMemo(() => new Map((hol.data ?? []).map((h) => [h.date, h.name])), [hol.data]);

  const view = useMemo(() => {
    if (!q.data) return null;
    let rows = q.data.people;
    // Client-side safety net for the group filter (the mock API ignores group_id).
    if (groupId != null) {
      const members = groupById.get(groupId)?.member_ids;
      rows = rows.filter((r) => (members ? members.includes(r.person_id) : (personById.get(r.person_id)?.group_ids ?? [groupId]).includes(groupId)));
    }
    if (onlyOver) rows = rows.filter((r) => r.cells.some(isOver));
    let { dates } = q.data;
    if (hideWeekends) {
      // drop columns where nobody in view has capacity or load (weekends / shared holidays)
      const keepIdx = dates.map((_, i) => i).filter((i) => rows.some((r) => r.cells[i].capacity > 0 || r.cells[i].load > 0.01));
      dates = keepIdx.map((i) => q.data!.dates[i]);
      rows = rows.map((r) => ({ ...r, cells: keepIdx.map((i) => r.cells[i]) }));
    }
    return { ...q.data, dates, people: rows };
  }, [q.data, groupId, onlyOver, hideWeekends, groupById, personById]);

  const stats = useMemo(() => {
    if (!view) return null;
    let cap = 0;
    let load = 0;
    let overCells = 0;
    const overPeople = new Set<number>();
    for (const p of view.people)
      p.cells.forEach((c) => {
        cap += c.capacity;
        if (c.capacity > 0) load += c.load;
        if (isOver(c)) {
          overCells++;
          overPeople.add(p.person_id);
        }
      });
    return { cap, load, free: Math.max(0, cap - load), util: cap ? load / cap : 0, overCells, overPeople: overPeople.size };
  }, [view]);

  const shift = (weeks: number) => set({ from: addDaysISO(from, weeks * 7) });

  return (
    <Page wide className="pf-report-page pf-workload-page">
      <PageHeader
        className="pf-report-pageheader"
        eyebrow="Reports"
        title="Team workload"
        description="Allocated load against available capacity for every person, day by day. Capacity accounts for weekly-offs, holidays, leave and loans."
        actions={<ReportActions />}
      />

      <div className="pf-report space-y-5">
        <div className="pf-print-only mb-2 hidden items-end justify-between border-b border-border pb-3">
          <div>
            <div className="text-xs uppercase tracking-widest text-muted">PathFinder · Team workload</div>
            <div className="text-xl font-semibold">{formatRange(from, to)}</div>
          </div>
          <div className="text-right text-xs text-muted">
            {groupId != null && <>Group: {groupById.get(groupId)?.name}<br /></>}
            {projectId != null && <>Project: {projects.find((p) => p.id === projectId)?.name}</>}
          </div>
        </div>

        {/* filters: one row above the chart */}
        <Card className="no-print flex flex-wrap items-center gap-3 !py-3">
          <div className="flex items-center gap-1">
            <IconButton label="Previous week" onClick={() => shift(-1)}><ChevronLeft className="h-4 w-4" /></IconButton>
            <Button size="sm" variant="ghost" onClick={() => set({ from: null })} leftIcon={<CalendarRange className="h-3.5 w-3.5" />}>
              {formatRange(from, to)}
            </Button>
            <IconButton label="Next week" onClick={() => shift(1)}><ChevronRight className="h-4 w-4" /></IconButton>
          </div>
          <Segmented<Span>
            value={span}
            onChange={(v) => set({ span: v === '4w' ? null : v })}
            items={[{ value: '2w', label: '2 wks' }, { value: '4w', label: '4 wks' }, { value: '8w', label: '8 wks' }, { value: '13w', label: 'Quarter' }]}
          />
          <Select
            className="w-44"
            aria-label="Filter by calendar group"
            value={groupId != null ? String(groupId) : ''}
            placeholder="All groups"
            onChange={(v) => set({ group: v || null })}
            options={groups.map((g) => ({ value: String(g.id), label: g.name }))}
          />
          <Select
            className="w-52"
            aria-label="Filter by project"
            value={projectId != null ? String(projectId) : ''}
            placeholder="All projects"
            onChange={(v) => set({ project: v || null })}
            options={projects.map((p) => ({ value: String(p.id), label: `${p.code} · ${p.name}` }))}
          />
          <div className="ml-auto flex flex-wrap items-center gap-4">
            <Switch checked={onlyOver} onChange={setOnlyOver} label="Overloaded only" />
            <Switch checked={hideWeekends} onChange={setHideWeekends} label="Hide days off" />
            <Segmented<HeatMetric>
              value={metric}
              onChange={setMetric}
              items={[{ value: 'utilization', label: 'Load' }, { value: 'free', label: 'Free' }]}
            />
          </div>
        </Card>

        {stats && (
          <div className="pf-report-kpis grid grid-cols-2 gap-3 md:grid-cols-4">
            <StatCard label="People" value={view!.people.length} hint={`of ${people.filter((p) => p.active).length} active`} icon={<Users className="h-4 w-4" />} />
            <StatCard
              label="Utilization"
              value={`${Math.round(stats.util * 100)}%`}
              hint={`${stats.load.toFixed(1)} of ${stats.cap.toFixed(1)} person-days allocated`}
              tone={stats.util > 1 ? 'danger' : stats.util > 0.85 ? 'warning' : 'accent'}
              icon={<Gauge className="h-4 w-4" />}
            />
            <StatCard label="Free capacity" value={`${stats.free.toFixed(1)}d`} hint="Unallocated person-days in range" tone="success" icon={<CalendarRange className="h-4 w-4" />} />
            <StatCard
              label="Overloaded"
              value={stats.overPeople}
              hint={`${stats.overCells} person-day${stats.overCells === 1 ? '' : 's'} over capacity`}
              tone={stats.overPeople ? 'danger' : 'success'}
              icon={stats.overPeople ? <Flame className="h-4 w-4" /> : <AlertTriangle className="h-4 w-4" />}
            />
          </div>
        )}

        <Card className="pf-report-section">
          {q.isLoading ? (
            <SkeletonTable rows={8} cols={8} />
          ) : q.isError ? (
            <ErrorState error={q.error} onRetry={() => q.refetch()} title="Couldn't load workload" />
          ) : !view || view.people.length === 0 ? (
            <EmptyState
              illustration="people"
              title={onlyOver ? 'Nobody is overloaded in this range' : 'No people match these filters'}
              description={onlyOver ? 'Everyone has enough capacity for their allocated work.' : 'Try another group or project, or clear the filters.'}
              action={(groupId != null || projectId != null || onlyOver) && <Button onClick={() => { setOnlyOver(false); set({ group: null, project: null }); }}>Clear filters</Button>}
            />
          ) : (
            <div className={q.isFetching ? 'opacity-70 transition-opacity' : 'transition-opacity'}>
              <WorkloadHeatmap data={view} people={personById} metric={metric} holidays={groupId != null ? holidays : undefined} />
              <div className="mt-4 border-t border-border/50 pt-3">
                <HeatmapLegend metric={metric} />
              </div>
            </div>
          )}
        </Card>
      </div>
    </Page>
  );
}
