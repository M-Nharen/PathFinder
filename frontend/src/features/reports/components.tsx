import { AlertTriangle, CalendarClock, CheckCircle2, Diamond, Gauge, Target, TrendingDown, TrendingUp } from 'lucide-react';
import { useCallback, useEffect, useState, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { Avatar, Badge, Card, CardHeader, DataTable, EmptyState, ProgressBar, StatCard, type Column } from '@/components/ui';
import { cn, formatDate, formatShort, HEALTH_LABEL, pct, relativeDays, signedPts, STATUS_LABEL, STATUS_TONE } from '@/lib';
import type { Health } from '@/api/types';
import type { RMilestone, RTask } from './data';

/** Date range in the user's date format on both ends (lib's formatRange mixes formats). */
export const fmtRange = (a: string | null | undefined, b: string | null | undefined) =>
  !a && !b ? '—' : a === b ? formatDate(a) : `${formatDate(a)} – ${formatDate(b)}`;

/* ---------------------------------------------------------------- KPI tiles */
export const healthTone = (h: Health) => ({ on_track: 'success', at_risk: 'warning', late: 'danger' } as const)[h];
const healthIcon = (h: Health) => (h === 'on_track' ? <CheckCircle2 className="h-4 w-4" /> : <AlertTriangle className="h-4 w-4" />);

export function KpiRow({ percent, planned, variance, health, daysToTarget, targetDate, extra }: {
  percent: number; planned: number; variance: number; health: Health; daysToTarget: number | null; targetDate: string | null; extra?: ReactNode;
}) {
  return (
    <div className="pf-report-kpis grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-5">
      <StatCard label="Actual complete" value={pct(percent)} icon={<Gauge className="h-4 w-4" />} hint={<ProgressBar value={percent} planned={planned} size="xs" label="Actual vs planned" />} />
      <StatCard label="Planned by today" value={pct(planned)} icon={<Target className="h-4 w-4" />} tone="info" hint="Working days elapsed ÷ scheduled" />
      <StatCard
        label="Schedule variance"
        value={signedPts(variance)}
        tone={variance >= -5 ? 'success' : variance >= -15 ? 'warning' : 'danger'}
        icon={variance >= 0 ? <TrendingUp className="h-4 w-4" /> : <TrendingDown className="h-4 w-4" />}
        hint={variance >= 0 ? 'Ahead of plan' : 'Behind plan (actual − planned)'}
      />
      <StatCard label="Health" value={HEALTH_LABEL[health]} tone={healthTone(health)} icon={healthIcon(health)} hint="On track ≥ −5 · at risk ≥ −15 pts" />
      {extra ?? (
        <StatCard
          label="Days to target"
          value={daysToTarget == null ? '—' : daysToTarget}
          icon={<CalendarClock className="h-4 w-4" />}
          tone={daysToTarget != null && daysToTarget < 0 ? 'danger' : 'accent'}
          hint={targetDate ? `Target ${formatDate(targetDate)}` : 'No target date set'}
        />
      )}
    </div>
  );
}

/* --------------------------------------------------------------- task tables */
export function TaskTable({ rows, projectId, empty }: { rows: RTask[]; projectId: number; empty: string }) {
  const cols: Column<RTask>[] = [
    {
      key: 'name',
      header: 'Task',
      sort: (r) => r.name,
      cell: (r) => (
        <div className="min-w-0">
          <Link to={`/projects/${projectId}?task=${r.task_id}`} className="font-medium text-text hover:text-accent hover:underline">
            {r.wbs && <span className="mr-1.5 tabular-nums text-muted">{r.wbs}</span>}
            {r.name}
          </Link>
          {r.path.length > 0 && <div className="truncate text-xs text-muted">{r.path.join(' › ')}</div>}
        </div>
      ),
    },
    { key: 'who', header: 'Assignee', sort: (r) => r.assignee_name ?? '', cell: (r) => <span className="text-sm">{r.assignee_name ?? <span className="text-muted">Unassigned</span>}</span> },
    { key: 'end', header: 'Due', sort: (r) => r.end, cell: (r) => <span className="whitespace-nowrap tabular-nums">{formatShort(r.end)}<span className="ml-1.5 text-xs text-muted">{relativeDays(r.end)}</span></span> },
    { key: 'pct', header: 'Progress', sort: (r) => r.percent, width: 160, cell: (r) => <ProgressBar value={r.percent} planned={r.planned_percent} showLabel /> },
    {
      key: 'var',
      header: 'Variance',
      align: 'right',
      sort: (r) => r.variance,
      cell: (r) => <span className={cn('tabular-nums font-medium', r.variance < -15 ? 'text-danger' : r.variance < -5 ? 'text-warning' : 'text-muted')}>{signedPts(r.variance)}</span>,
    },
    {
      key: 'flags',
      header: '',
      cell: (r) => (
        <div className="flex justify-end gap-1">
          {r.is_critical && <Badge tone="danger">Critical</Badge>}
          {r.status && <Badge tone={STATUS_TONE[r.status]}>{STATUS_LABEL[r.status]}</Badge>}
        </div>
      ),
    },
  ];
  return (
    <DataTable
      rows={rows}
      columns={cols}
      rowKey={(r) => r.task_id}
      initialSort={{ key: 'var', dir: 'asc' }}
      empty={<EmptyState compact illustration="chart" title={empty} />}
    />
  );
}

/* ---------------------------------------------------------------- milestones */
export function MilestoneList({ milestones }: { milestones: RMilestone[] }) {
  if (!milestones.length) return <EmptyState compact illustration="route" title="No milestones in this project" />;
  const sorted = [...milestones].sort((a, b) => (a.date ?? '9999').localeCompare(b.date ?? '9999'));
  return (
    <ol className="relative space-y-3 pl-5 before:absolute before:bottom-2 before:left-[7px] before:top-2 before:w-px before:bg-border">
      {sorted.map((m) => {
        const state = m.done ? 'done' : m.late ? 'late' : 'open';
        return (
          <li key={m.task_id} className="relative flex items-start justify-between gap-3">
            <span
              className={cn(
                'absolute -left-5 top-1 flex h-[15px] w-[15px] items-center justify-center',
                state === 'done' ? 'text-success' : state === 'late' ? 'text-danger' : 'text-accent',
              )}
              aria-hidden
            >
              <Diamond className="h-3.5 w-3.5" fill={state === 'open' ? 'rgb(var(--surface))' : 'currentColor'} strokeWidth={2.5} />
            </span>
            <div className="min-w-0">
              <div className="truncate text-sm font-medium">{m.name}</div>
              <div className="text-xs text-muted">
                {formatDate(m.date)} · {relativeDays(m.date)}
                {m.slack_days != null && !m.done && <> · slack {m.slack_days}d</>}
              </div>
            </div>
            <div className="flex shrink-0 gap-1">
              {m.is_critical && !m.done && <Badge tone="danger">Critical</Badge>}
              <Badge tone={state === 'done' ? 'success' : state === 'late' ? 'danger' : 'neutral'} dot>
                {state === 'done' ? 'Done' : state === 'late' ? 'Missed' : 'Upcoming'}
              </Badge>
            </div>
          </li>
        );
      })}
    </ol>
  );
}

/* --------------------------------------------------------- section wrapper */
export function Section({ title, subtitle, icon, actions, children, className }: {
  title: ReactNode; subtitle?: ReactNode; icon?: ReactNode; actions?: ReactNode; children: ReactNode; className?: string;
}) {
  return (
    <Card className={cn('pf-report-section', className)}>
      <CardHeader title={title} subtitle={subtitle} icon={icon} actions={actions} />
      {children}
    </Card>
  );
}

export function PersonCell({ name, color }: { name: string; color?: string | null }) {
  return (
    <span className="inline-flex min-w-0 items-center gap-2">
      <Avatar name={name} color={color} size="xs" />
      <span className="truncate">{name}</span>
    </span>
  );
}

/* ------------------------------------------------------------------ printing */
/**
 * Print the current report as an A4 page. Charts are sized from their container,
 * so we narrow the report to the A4 content width first, give ECharts a frame to
 * resize, then open the print dialog.
 */
export function usePrintReport() {
  const [printing, setPrinting] = useState(false);
  useEffect(() => {
    const before = () => document.documentElement.classList.add('pf-printing');
    const after = () => {
      document.documentElement.classList.remove('pf-printing');
      setPrinting(false);
    };
    window.addEventListener('beforeprint', before);
    window.addEventListener('afterprint', after);
    return () => {
      window.removeEventListener('beforeprint', before);
      window.removeEventListener('afterprint', after);
    };
  }, []);
  return {
    printing,
    print: useCallback(() => {
      setPrinting(true);
      document.documentElement.classList.add('pf-printing');
      requestAnimationFrame(() => requestAnimationFrame(() => setTimeout(() => window.print(), 120)));
    }, []),
  };
}
