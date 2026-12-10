import { AlertTriangle, ArrowRight, BarChart3, Briefcase, CalendarOff, Flame, Gauge, Grid3x3, ListChecks } from 'lucide-react';
import { Link, useNavigate } from 'react-router-dom';
import { ErrorState, Page, PageHeader } from '@/components';
import { Badge, Button, Card, DataTable, EmptyState, HealthPill, ProgressBar, StatCard, type Column } from '@/components/ui';
import { formatDate, pct, PROJECT_STATUS_LABEL, PROJECT_STATUS_TONE, signedPts, useLookups } from '@/lib';
import { cn } from '@/lib/cn';
import { PortfolioChart } from './charts';
import { fmtRange as formatRange, PersonCell, Section } from './components';
import { usePortfolioReport, type PortfolioProject } from './data';
import { ReportActions, ReportSkeleton } from './ProjectReport';
import './print.css';

export function PortfolioReportPage() {
  const q = usePortfolioReport();
  const navigate = useNavigate();
  const { personById } = useLookups();

  const cols: Column<PortfolioProject>[] = [
    {
      key: 'name',
      header: 'Project',
      sort: (p) => p.name,
      cell: (p) => (
        <div className="flex min-w-0 items-center gap-2.5">
          <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ background: p.color }} aria-hidden />
          <div className="min-w-0">
            <div className="truncate font-medium">{p.name}</div>
            <div className="text-xs text-muted">{p.code} · {formatRange(p.start, p.end)}</div>
          </div>
        </div>
      ),
    },
    { key: 'status', header: 'Status', sort: (p) => p.status, cell: (p) => <Badge tone={PROJECT_STATUS_TONE[p.status]}>{PROJECT_STATUS_LABEL[p.status]}</Badge> },
    { key: 'pct', header: 'Actual vs planned', sort: (p) => p.percent, width: 200, cell: (p) => <ProgressBar value={p.percent} planned={p.planned_percent} showLabel /> },
    {
      key: 'var',
      header: 'Variance',
      align: 'right',
      sort: (p) => p.variance,
      cell: (p) => <span className={cn('font-medium tabular-nums', p.variance < -15 ? 'text-danger' : p.variance < -5 ? 'text-warning' : 'text-muted')}>{signedPts(p.variance)}</span>,
    },
    { key: 'health', header: 'Health', sort: (p) => ({ late: 0, at_risk: 1, on_track: 2 })[p.health], cell: (p) => <HealthPill health={p.health} /> },
    { key: 'late', header: 'Late', align: 'right', sort: (p) => p.late_count, cell: (p) => <span className="tabular-nums">{p.late_count ?? '—'}</span> },
    {
      key: 'target',
      header: 'Target',
      sort: (p) => p.target_end_date,
      cell: (p) => (
        <span className="whitespace-nowrap tabular-nums">
          {formatDate(p.target_end_date)}
          {p.days_to_target != null && <span className="ml-1.5 text-xs text-muted">{p.days_to_target}d</span>}
        </span>
      ),
    },
    { key: 'go', header: '', cell: () => <ArrowRight className="ml-auto h-4 w-4 text-muted opacity-0 transition-opacity group-hover:opacity-100" /> },
  ];

  return (
    <Page className="pf-report-page">
      <PageHeader
        className="pf-report-pageheader"
        title="Reports"
        description="Portfolio health at a glance. Open a project for its burn-up, phases, people and milestones."
        actions={
          <>
            <Button className="no-print" size="sm" variant="ghost" leftIcon={<Grid3x3 className="h-3.5 w-3.5" />} onClick={() => navigate('/reports/workload')}>Team workload</Button>
            <ReportActions />
          </>
        }
      />
      {q.isLoading ? (
        <ReportSkeleton />
      ) : q.isError || !q.data ? (
        <Card><ErrorState error={q.error} onRetry={() => q.refetch()} title="Couldn't load the portfolio report" /></Card>
      ) : q.data.projects.length === 0 ? (
        <Card>
          <EmptyState illustration="chart" title="No projects to report on" description="Create a project and schedule some tasks to see reports here." action={<Button variant="primary" onClick={() => navigate('/projects')}>Go to projects</Button>} />
        </Card>
      ) : (
        <div className="pf-report space-y-5">
          <div className="pf-print-only mb-2 hidden items-end justify-between border-b border-border pb-3">
            <div>
              <div className="text-xs uppercase tracking-widest text-muted">PathFinder · Portfolio report</div>
              <div className="text-xl font-semibold">All projects</div>
            </div>
            <div className="text-right text-xs text-muted">As of {formatDate(q.data.as_of ?? new Date().toISOString().slice(0, 10))}</div>
          </div>

          <div className="pf-report-kpis grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-5">
            <StatCard label="Active projects" value={q.data.kpis.active_projects} hint={`${q.data.kpis.project_count} in total`} icon={<Briefcase className="h-4 w-4" />} />
            <StatCard
              label="Avg. complete"
              value={pct(q.data.kpis.avg_percent)}
              hint={<ProgressBar value={q.data.kpis.avg_percent} planned={q.data.kpis.avg_planned_percent} size="xs" label="Average actual vs planned" />}
              icon={<Gauge className="h-4 w-4" />}
            />
            <StatCard
              label="Avg. variance"
              value={signedPts(q.data.kpis.avg_percent - q.data.kpis.avg_planned_percent)}
              tone={q.data.kpis.avg_percent - q.data.kpis.avg_planned_percent >= -5 ? 'success' : 'warning'}
              hint={`Planned ${pct(q.data.kpis.avg_planned_percent)} by today`}
              icon={<BarChart3 className="h-4 w-4" />}
            />
            <StatCard
              label="Health"
              value={<span className="flex items-baseline gap-3 text-[1.25rem]"><span className="text-success">{q.data.kpis.on_track}</span><span className="text-warning">{q.data.kpis.at_risk}</span><span className="text-danger">{q.data.kpis.late}</span></span>}
              hint="on track · at risk · late"
              tone={q.data.kpis.late ? 'danger' : q.data.kpis.at_risk ? 'warning' : 'success'}
              icon={<AlertTriangle className="h-4 w-4" />}
            />
            <StatCard
              label="Late tasks"
              value={q.data.kpis.late_tasks}
              tone={q.data.kpis.late_tasks ? 'danger' : 'success'}
              hint={`${q.data.kpis.overloaded_people} overloaded ${q.data.kpis.overloaded_people === 1 ? 'person' : 'people'}`}
              icon={<ListChecks className="h-4 w-4" />}
            />
          </div>

          <DataTable rows={q.data.projects} columns={cols} rowKey={(p) => p.project_id} onRowClick={(p) => navigate(`/reports/${p.project_id}`)} initialSort={{ key: 'var', dir: 'asc' }} />

          <div className="grid gap-5 xl:grid-cols-5">
            <Section className="xl:col-span-3" title="Actual vs planned by project" subtitle="% complete today" icon={<BarChart3 className="h-4 w-4" />}>
              <div className="pf-report-chart"><PortfolioChart projects={q.data.projects} /></div>
            </Section>
            <Section
              className="xl:col-span-2"
              title="Overloaded people"
              subtitle="Load above capacity in the next two weeks"
              icon={<Flame className="h-4 w-4" />}
              actions={<Link to="/reports/workload" className="no-print text-xs font-medium text-accent hover:underline">Open heatmap</Link>}
            >
              {q.data.overloaded_people.length ? (
                <ul className="divide-y divide-border/50">
                  {q.data.overloaded_people.map((o) => (
                    <li key={o.person_id} className="flex items-center justify-between gap-3 py-2.5">
                      <Link to={`/people/${o.person_id}`} className="min-w-0 hover:text-accent">
                        <PersonCell name={o.name} color={personById.get(o.person_id)?.color} />
                      </Link>
                      <div className="flex shrink-0 items-center gap-2 text-xs text-muted">
                        {o.first_day && <span>from {formatDate(o.first_day)}</span>}
                        <Badge tone="danger" dot>{o.days != null ? `${o.days} day${o.days === 1 ? '' : 's'}` : 'Overloaded'}</Badge>
                      </div>
                    </li>
                  ))}
                </ul>
              ) : q.data.kpis.overloaded_people > 0 ? (
                <p className="text-sm text-muted">{q.data.kpis.overloaded_people} people are over capacity. See the team workload heatmap.</p>
              ) : (
                <EmptyState compact illustration="people" title="Nobody is overloaded" />
              )}
              {q.data.kpis.people_on_leave_this_week != null && (
                <div className="mt-4 flex items-center gap-2 rounded-lg bg-surface-2/60 px-3 py-2 text-xs text-muted">
                  <CalendarOff className="h-3.5 w-3.5" /> {q.data.kpis.people_on_leave_this_week} on leave this week
                </div>
              )}
            </Section>
          </div>
        </div>
      )}
    </Page>
  );
}
