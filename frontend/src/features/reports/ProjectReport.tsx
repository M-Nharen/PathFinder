import { AlertTriangle, BarChart3, CalendarOff, Clock, Diamond, Download, Layers, Plane, Printer, Users } from 'lucide-react';
import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { ErrorState, Page, PageHeader } from '@/components';
import { Badge, Button, Card, EmptyState, HealthPill, Select, SkeletonCard, Table, TBody, Td, Th, THead, toast, Tr } from '@/components/ui';
import { reportsApi } from '@/api';
import { useCrumb } from '@/layout/useCrumb';
import { formatDate, PROJECT_STATUS_LABEL, PROJECT_STATUS_TONE, useLookups } from '@/lib';
import { BurnupChart, PersonChart, PhaseChart } from './charts';
import { fmtRange as formatRange, KpiRow, MilestoneList, PersonCell, Section, TaskTable, usePrintReport } from './components';
import { useProjectReport, type ProjectReportData } from './data';
import './print.css';

/** Export + print buttons shared by the report pages. */
export function ReportActions({ projectId, code }: { projectId?: number; code?: string }) {
  const { print, printing } = usePrintReport();
  const [busy, setBusy] = useState(false);
  const exportXlsx = async () => {
    if (projectId == null) return;
    setBusy(true);
    try {
      await reportsApi.exportXlsx(projectId, `pathfinder-${(code || `project-${projectId}`).toLowerCase()}-report.xlsx`);
      toast.success('Excel report downloaded');
    } catch (e) {
      toast.fromError(e, 'Export failed');
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="no-print flex items-center gap-2">
      <Button size="sm" variant="secondary" leftIcon={<Printer className="h-3.5 w-3.5" />} onClick={print} loading={printing}>
        Print / PDF
      </Button>
      {projectId != null && (
        <Button size="sm" variant="primary" leftIcon={<Download className="h-3.5 w-3.5" />} onClick={exportXlsx} loading={busy}>
          Export Excel
        </Button>
      )}
    </div>
  );
}

/**
 * The full per-project report body. Exported so the Project page's "Report" tab
 * (workstream C) can embed it: `<ProjectReportView projectId={id} />`.
 */
export function ProjectReportView({ projectId, showActions = true }: { projectId: number; showActions?: boolean }) {
  const q = useProjectReport(projectId);
  if (q.isLoading) return <ReportSkeleton />;
  if (q.isError || !q.data) return <Card><ErrorState error={q.error} onRetry={() => q.refetch()} title="Couldn't load the report" /></Card>;
  return <ReportBody r={q.data} showActions={showActions} />;
}

function ReportBody({ r, showActions }: { r: ProjectReportData; showActions: boolean }) {
  const { personById, projectById } = useLookups();
  const late = r.late_tasks.length;
  const risk = r.at_risk.length;
  const leaveDaysByPerson = new Map<number, number>();
  for (const l of r.leave_impact) leaveDaysByPerson.set(l.person_id, (leaveDaysByPerson.get(l.person_id) ?? 0) + l.days);

  return (
    <div className="pf-report space-y-5">
      {/* print-only header */}
      <div className="pf-print-only mb-2 hidden items-end justify-between border-b border-border pb-3">
        <div>
          <div className="text-xs uppercase tracking-widest text-muted">PathFinder · Project report</div>
          <div className="text-xl font-semibold">{r.name} <span className="text-muted">({r.code})</span></div>
        </div>
        <div className="text-right text-xs text-muted">
          Generated {formatDate(new Date().toISOString().slice(0, 10))}<br />
          Schedule {formatRange(r.start, r.end)}
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2 text-sm text-muted">
          <span className="h-2.5 w-2.5 rounded-full" style={{ background: r.color }} aria-hidden />
          <Badge tone={PROJECT_STATUS_TONE[r.status]}>{PROJECT_STATUS_LABEL[r.status]}</Badge>
          <HealthPill health={r.health} />
          <span>Scheduled {formatRange(r.start, r.end)}</span>
          {r.forecast_slip_days != null && r.target_end_date && (
            <span className={r.forecast_slip_days > 0 ? 'text-danger' : ''}>
              · forecast {r.forecast_slip_days > 0 ? `${r.forecast_slip_days}d after` : `${-r.forecast_slip_days}d before`} target
            </span>
          )}
          {r.leaf_count != null && r.done_count != null && <span>· {r.done_count}/{r.leaf_count} tasks done</span>}
        </div>
        {showActions && <ReportActions projectId={r.project_id} code={r.code} />}
      </div>

      <KpiRow percent={r.percent} planned={r.planned_percent} variance={r.variance} health={r.health} daysToTarget={r.days_to_target} targetDate={r.target_end_date} />

      <div className="grid gap-5 xl:grid-cols-5">
        <Section className="xl:col-span-3" title="Burn-up" subtitle="Cumulative % complete per week, actual vs planned" icon={<BarChart3 className="h-4 w-4" />}>
          {r.burnup.length ? <div className="pf-report-chart"><BurnupChart data={r.burnup} /></div> : <EmptyState compact illustration="chart" title="No schedule yet" />}
        </Section>
        <Section className="xl:col-span-2" title="Progress by phase" subtitle="Top-level tasks · bar = actual, tick = planned" icon={<Layers className="h-4 w-4" />}>
          {r.phases.length ? <div className="pf-report-chart"><PhaseChart phases={r.phases} /></div> : <EmptyState compact illustration="chart" title="No phases" />}
        </Section>
      </div>

      <div className="grid gap-5 xl:grid-cols-5">
        <Section className="xl:col-span-3" title="Contribution by person" subtitle="Effort (working days at 100%) completed vs remaining" icon={<Users className="h-4 w-4" />}>
          {r.per_person.length ? (
            <>
              <div className="pf-report-chart"><PersonChart people={r.per_person} /></div>
              <Table className="mt-3">
                <THead>
                  <tr><Th>Person</Th><Th className="text-right">Tasks</Th><Th className="text-right">Effort</Th><Th className="text-right">Done</Th><Th className="text-right">Complete</Th></tr>
                </THead>
                <TBody>
                  {[...r.per_person].sort((a, b) => b.weight - a.weight).map((p) => (
                    <Tr key={p.person_id}>
                      <Td><Link to={`/people/${p.person_id}`} className="hover:text-accent"><PersonCell name={p.name} color={p.color ?? personById.get(p.person_id)?.color} /></Link></Td>
                      <Td className="text-right tabular-nums">{p.done_count != null ? `${p.done_count}/${p.task_count}` : p.task_count}</Td>
                      <Td className="text-right tabular-nums">{p.weight.toFixed(1)}d</Td>
                      <Td className="text-right tabular-nums">{p.done_days.toFixed(1)}d</Td>
                      <Td className="text-right tabular-nums font-medium">{Math.round(p.percent)}%</Td>
                    </Tr>
                  ))}
                </TBody>
              </Table>
            </>
          ) : (
            <EmptyState compact illustration="people" title="No assigned work yet" />
          )}
        </Section>
        <Section className="xl:col-span-2" title="Milestones" subtitle={`${r.milestones.filter((m) => m.done).length} of ${r.milestones.length} reached`} icon={<Diamond className="h-4 w-4" />}>
          <MilestoneList milestones={r.milestones} />
        </Section>
      </div>

      <Section
        title="Late tasks"
        subtitle="Past their scheduled end and unfinished, or more than 15 pts behind plan"
        icon={<AlertTriangle className="h-4 w-4" />}
        actions={<Badge tone={late ? 'danger' : 'success'} dot>{late} late</Badge>}
      >
        <TaskTable rows={r.late_tasks} projectId={r.project_id} empty="Nothing is late" />
      </Section>
      <Section
        title="At risk"
        subtitle="Between 5 and 15 pts behind plan"
        icon={<Clock className="h-4 w-4" />}
        actions={<Badge tone={risk ? 'warning' : 'success'} dot>{risk} at risk</Badge>}
      >
        <TaskTable rows={r.at_risk} projectId={r.project_id} empty="No tasks at risk" />
      </Section>

      <div className="grid gap-5 lg:grid-cols-2">
        <Section
          title="Leave impact"
          subtitle="Leave taken by people on this project during its schedule"
          icon={<CalendarOff className="h-4 w-4" />}
          actions={<Badge tone="info">{r.leave_days.toFixed(1)} days</Badge>}
        >
          {r.leave_impact.length ? (
            <Table>
              <THead><tr><Th>Person</Th><Th>Type</Th><Th>When</Th><Th className="text-right">Days</Th></tr></THead>
              <TBody>
                {r.leave_impact.map((l, i) => (
                  <Tr key={l.leave_id ?? i}>
                    <Td><PersonCell name={l.name || personById.get(l.person_id)?.name || '?'} color={personById.get(l.person_id)?.color} /></Td>
                    <Td className="text-muted">{l.leave_type}</Td>
                    <Td className="whitespace-nowrap tabular-nums">{formatRange(l.start, l.end)}</Td>
                    <Td className="text-right tabular-nums">{l.days.toFixed(1)}</Td>
                  </Tr>
                ))}
              </TBody>
            </Table>
          ) : r.leave_days > 0 ? (
            <p className="text-sm text-muted">{r.leave_days.toFixed(1)} working days of leave overlap the schedule.</p>
          ) : (
            <EmptyState compact illustration="calendar" title="No leave during this project" />
          )}
        </Section>
        <Section
          title="Loan impact"
          subtitle="Capacity lent to other work during this project"
          icon={<Plane className="h-4 w-4" />}
          actions={<Badge tone="info">{r.loan_days.toFixed(1)} days</Badge>}
        >
          {r.loan_impact.length ? (
            <Table>
              <THead><tr><Th>Person</Th><Th>Lent to</Th><Th>When</Th><Th className="whitespace-nowrap text-right">Days lost</Th></tr></THead>
              <TBody>
                {r.loan_impact.map((l, i) => (
                  <Tr key={l.loan_id ?? i}>
                    <Td><PersonCell name={l.name || personById.get(l.person_id)?.name || '?'} color={personById.get(l.person_id)?.color} /></Td>
                    <Td className="text-muted">{(l.destination_project_id != null && projectById.get(l.destination_project_id)?.name) || l.destination} <span className="tabular-nums">· {l.allocation_pct}%</span></Td>
                    <Td className="whitespace-nowrap tabular-nums">{formatRange(l.start, l.end)}</Td>
                    <Td className="text-right tabular-nums">{l.days.toFixed(1)}</Td>
                  </Tr>
                ))}
              </TBody>
            </Table>
          ) : r.loan_days > 0 ? (
            <p className="text-sm text-muted">{r.loan_days.toFixed(1)} working days lent elsewhere during the schedule.</p>
          ) : (
            <EmptyState compact illustration="people" title="Nobody was lent out" />
          )}
        </Section>
      </div>
    </div>
  );
}

export function ReportSkeleton() {
  return (
    <div className="space-y-5" aria-busy="true">
      <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-5">
        {Array.from({ length: 5 }).map((_, i) => <SkeletonCard key={i} />)}
      </div>
      <div className="grid gap-5 xl:grid-cols-2"><SkeletonCard className="h-72" /><SkeletonCard className="h-72" /></div>
    </div>
  );
}

/** Route: /reports/:projectId */
export function ProjectReportPage() {
  const { projectId } = useParams();
  const id = Number(projectId);
  const navigate = useNavigate();
  const { projects } = useLookups();
  const q = useProjectReport(Number.isFinite(id) ? id : null);
  useCrumb(q.data?.name);
  return (
    <Page>
      <PageHeader
        className="pf-report-pageheader"
        eyebrow="Project report"
        title={q.data?.name ?? 'Project report'}
        description="Actual vs planned progress, burn-up, people, milestones and capacity impact."
        actions={
          projects.length > 1 && (
            <Select
              className="no-print w-56"
              aria-label="Switch project"
              value={String(id)}
              onChange={(v) => navigate(`/reports/${v}`)}
              options={projects.map((p) => ({ value: String(p.id), label: `${p.code} · ${p.name}` }))}
            />
          )
        }
      />
      {Number.isFinite(id) ? <ProjectReportView projectId={id} /> : <Card><EmptyState title="Unknown project" /></Card>}
    </Page>
  );
}
