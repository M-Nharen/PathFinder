import { useQuery } from '@tanstack/react-query';
import { CalendarClock, CheckCircle2, Diamond, Download, Flame, Gauge, TrendingDown, TrendingUp } from 'lucide-react';
import { useState } from 'react';
import { qk, reportsApi } from '@/api';
import type { BurnupPoint, Health, ID, Project } from '@/api/types';
import { EChart } from '@/components/EChart';
import { ErrorState } from '@/components/ErrorState';
import { Badge, Button, Card, CardHeader, EmptyState, HealthPill, ProgressBar, Skeleton, StatCard, toast } from '@/components/ui';
import { cn } from '@/lib/cn';
import { formatDate, formatShort } from '@/lib/dates';
import { pct, signedPts } from '@/lib/format';

type Loose = Record<string, unknown>;
interface Phase { task_id: ID; name: string; percent: number; planned_percent: number }
interface Milestone { task_id: ID; name: string; date: string | null; done: boolean; is_critical: boolean; late?: boolean }
interface LateTask { task_id: ID; name: string; end: string | null; percent: number; planned_percent: number; variance: number }

/** Compact project report (Project page → Report tab). The full report lives in features/reports. */
export function ReportTab({ project, onOpenTask }: { project: Project; onOpenTask: (id: ID) => void }) {
  const q = useQuery({ queryKey: qk.projectReport(project.id), queryFn: () => reportsApi.project(project.id) });
  const [exporting, setExporting] = useState(false);

  if (q.isLoading) {
    return (
      <div className="space-y-4">
        <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">{Array.from({ length: 4 }, (_, i) => <Skeleton key={i} className="h-28" rounded="lg" />)}</div>
        <Skeleton className="h-80" rounded="lg" />
      </div>
    );
  }
  if (q.error || !q.data) return <Card><ErrorState error={q.error} onRetry={() => q.refetch()} /></Card>;

  const r = q.data as unknown as Loose;
  const percent = Number(r.percent ?? 0);
  const planned = Number(r.planned_percent ?? 0);
  const variance = Number(r.variance ?? percent - planned);
  const health = (r.health ?? 'on_track') as Health;
  const daysToTarget = (r.days_to_target ?? null) as number | null;
  const burnup = (r.burnup ?? []) as BurnupPoint[];
  const phases = (r.phases ?? []) as Phase[];
  const milestones = (r.milestones ?? []) as Milestone[];
  const late = [...((r.late_tasks ?? []) as LateTask[]), ...((r.at_risk ?? []) as LateTask[])];
  const end = (r.end ?? (r.project as Loose | undefined)?.computed_end ?? project.computed_end) as string | null;

  const doExport = async () => {
    setExporting(true);
    try { await reportsApi.exportXlsx(project.id, `${project.code}-report.xlsx`); } catch (e) { toast.fromError(e); } finally { setExporting(false); }
  };

  return (
    <div className="space-y-4">
      <div className="flex justify-end">
        <Button size="sm" variant="secondary" loading={exporting} leftIcon={<Download className="h-4 w-4" />} onClick={doExport}>Export Excel</Button>
      </div>
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <StatCard label="Actual" value={pct(percent)} icon={<Gauge className="h-4 w-4" />} hint={<ProgressBar value={percent} planned={planned} size="xs" />} />
        <StatCard label="Planned" value={pct(planned)} icon={<CalendarClock className="h-4 w-4" />} tone="info" hint="Working days elapsed vs total" />
        <StatCard label="Variance" value={signedPts(variance)} icon={variance < 0 ? <TrendingDown className="h-4 w-4" /> : <TrendingUp className="h-4 w-4" />}
          tone={health === 'late' ? 'danger' : health === 'at_risk' ? 'warning' : 'success'} hint={<HealthPill health={health} />} />
        <StatCard label="Finish" value={<span className="text-xl">{formatDate(end)}</span>} icon={<CheckCircle2 className="h-4 w-4" />}
          tone={daysToTarget != null && daysToTarget < 0 ? 'danger' : 'accent'}
          hint={project.target_end_date ? `Target ${formatDate(project.target_end_date)}${daysToTarget != null ? ` · ${daysToTarget} days left` : ''}` : 'No target date'} />
      </div>

      <div className="grid gap-4 xl:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
        <Card>
          <CardHeader title="Burn-up" subtitle="Cumulative % complete per week — actual vs planned" />
          {burnup.length ? (
            <EChart
              height={290}
              ariaLabel="Burn-up chart"
              option={(t) => ({
                tooltip: { trigger: 'axis', valueFormatter: (v: number | null) => (v == null ? '—' : `${Math.round(v)}%`) },
                legend: { top: 0, right: 0, data: ['Actual', 'Planned'] },
                grid: { left: 8, right: 12, top: 32, bottom: 8 },
                xAxis: { type: 'category', boundaryGap: false, data: burnup.map((b) => formatShort(b.week)) },
                yAxis: { type: 'value', max: 100, axisLabel: { formatter: '{value}%' } },
                series: [
                  { name: 'Planned', type: 'line', data: burnup.map((b) => b.planned), symbol: 'none', lineStyle: { type: 'dashed', width: 2, color: t.muted }, itemStyle: { color: t.muted } },
                  { name: 'Actual', type: 'line', data: burnup.map((b) => b.actual), symbol: 'circle', symbolSize: 6, smooth: 0.25, lineStyle: { width: 2.5, color: project.color }, itemStyle: { color: project.color },
                    areaStyle: { color: { type: 'linear', x: 0, y: 0, x2: 0, y2: 1, colorStops: [{ offset: 0, color: `${project.color}55` }, { offset: 1, color: `${project.color}00` }] } } },
                ],
              })}
            />
          ) : <EmptyState compact illustration="chart" title="No progress logged yet" description="Log progress in the weekly update to build the burn-up." />}
        </Card>

        <Card>
          <CardHeader title="Progress by phase" subtitle="Top-level tasks" />
          {!phases.length ? <p className="text-sm text-muted">No phases.</p> : (
            <ul className="space-y-3">
              {phases.map((ph) => (
                <li key={ph.task_id}>
                  <button type="button" className="w-full text-left" onClick={() => onOpenTask(ph.task_id)}>
                    <div className="mb-1 flex items-center justify-between text-sm">
                      <span className="truncate hover:text-accent">{ph.name}</span>
                      <span className={cn('text-xs tabular-nums', ph.percent - ph.planned_percent < -5 ? 'text-warning' : 'text-muted')}>{Math.round(ph.percent)}% / {Math.round(ph.planned_percent)}%</span>
                    </div>
                    <ProgressBar value={ph.percent} planned={ph.planned_percent} color={project.color} />
                  </button>
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader title="Milestones" icon={<Diamond className="h-4 w-4" />} />
          {!milestones.length ? <p className="text-sm text-muted">No milestones in this project.</p> : (
            <ul className="divide-y divide-border/50">
              {milestones.map((m) => (
                <li key={m.task_id}>
                  <button type="button" onClick={() => onOpenTask(m.task_id)} className="flex w-full items-center gap-3 py-2 text-left text-sm hover:text-accent">
                    <Diamond className={cn('h-3.5 w-3.5', m.done ? 'text-success' : 'text-accent-2')} fill="currentColor" />
                    <span className="flex-1 truncate">{m.name}</span>
                    {m.is_critical && !m.done && <Flame className="h-3.5 w-3.5 text-danger" aria-label="Critical" />}
                    {m.done ? <Badge tone="success">Done</Badge> : m.late ? <Badge tone="danger">Late</Badge> : null}
                    <span className="w-20 text-right text-xs tabular-nums text-muted">{formatShort(m.date)}</span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </Card>
        <Card>
          <CardHeader title="Behind schedule" subtitle="Late and at-risk tasks" icon={<TrendingDown className="h-4 w-4" />} />
          {!late.length ? <p className="rounded-lg bg-success/10 px-3 py-2.5 text-sm text-success">Every task is on track.</p> : (
            <ul className="divide-y divide-border/50">
              {late.slice(0, 10).map((t) => (
                <li key={t.task_id}>
                  <button type="button" onClick={() => onOpenTask(t.task_id)} className="flex w-full items-center gap-3 py-2 text-left text-sm hover:text-accent">
                    <span className="flex-1 truncate">{t.name}</span>
                    <span className="w-24"><ProgressBar value={t.percent} planned={t.planned_percent} size="xs" tone="warning" /></span>
                    <span className={cn('w-16 text-right text-xs tabular-nums', t.variance < -15 ? 'text-danger' : 'text-warning')}>{signedPts(t.variance, 0)}</span>
                    <span className="w-14 text-right text-xs tabular-nums text-muted">{formatShort(t.end)}</span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>
    </div>
  );
}
