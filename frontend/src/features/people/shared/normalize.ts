/**
 * Adapters that accept both the mock layer's shapes (src/api/types.ts) and the
 * real backend's shapes (see DECISIONS.md, workstream A), so workstream D's
 * screens work against either without touching the shared API client.
 */
import type {
  ID, ISODate, LeaveBalance, LoanSummary, PersonSchedule, ProgressLog, TaskStatus, WeekProgressResponse,
} from '@/api/types';

/* ------------------------------------------------------------ weekly progress */
export interface WeekRow {
  task_id: ID;
  project_id: ID;
  project_name: string;
  project_code: string | null;
  project_color: string | null;
  name: string;
  path: string[];
  assignee_id: ID | null;
  start: ISODate | null;
  end: ISODate | null;
  /** cumulative % at the end of the selected week (incl. this week's log) */
  current: number;
  /** cumulative % before the selected week (base for "+delta") */
  previous: number;
  planned: number;
  status: TaskStatus;
  is_milestone: boolean;
  last_log: ProgressLog | null;
  week_log: ProgressLog | null;
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Loose = any;

export function normalizeWeek(res: WeekProgressResponse | Loose): WeekRow[] {
  const raw: Loose[] = res?.tasks ?? res?.rows ?? [];
  return raw.map((r) => {
    const weekLog: ProgressLog | null = r.this_week ?? r.week_log ?? null;
    const lastLog: ProgressLog | null = r.last_log ?? null;
    const current = Number(r.percent ?? r.current_percent ?? 0);
    let previous: number;
    if (r.previous_percent !== undefined) previous = Number(r.previous_percent);
    else if (weekLog && lastLog && lastLog.week_start < weekLog.week_start) previous = lastLog.percent_complete;
    else if (weekLog) previous = weekLog.delta_entered != null ? Math.max(0, weekLog.percent_complete - weekLog.delta_entered) : current;
    else previous = current;
    return {
      task_id: r.task_id,
      project_id: r.project_id,
      project_name: r.project_name ?? `Project ${r.project_id}`,
      project_code: r.project_code ?? null,
      project_color: r.project_color ?? null,
      name: r.name,
      path: r.path ?? [],
      assignee_id: r.effective_assignee_id ?? r.assignee_id ?? null,
      start: r.computed_start ?? r.start ?? null,
      end: r.computed_end ?? r.end ?? null,
      current,
      previous,
      planned: Number(r.planned_percent ?? 0),
      status: r.status ?? 'not_started',
      is_milestone: !!r.is_milestone,
      last_log: lastLog,
      week_log: weekLog,
    } satisfies WeekRow;
  });
}

/* -------------------------------------------------------------- loan summary */
export interface LoanSummaryN {
  total: number;
  perPerson: { person_id: ID; name: string | null; days: number }[];
  /** capacity lost by the *source* projects the lent person was scheduled on */
  perProject: { project_id: ID | null; name: string; days: number }[];
  /** where people were lent to */
  perDestination: { project_id: ID | null; name: string; days: number }[];
}

export function normalizeLoanSummary(res: LoanSummary | Loose): LoanSummaryN {
  const perPerson = (res?.per_person ?? []).map((p: Loose) => ({ person_id: p.person_id, name: p.name ?? null, days: Number(p.days ?? p.days_lost ?? 0) }));
  const mapProj = (p: Loose) => ({ project_id: p.project_id ?? p.destination_project_id ?? null, name: p.name ?? p.label ?? 'External', days: Number(p.days ?? p.days_lost ?? 0) });
  const perProject = (res?.per_project ?? []).map(mapProj);
  const perDestination = res?.per_destination ? res.per_destination.map(mapProj) : perProject;
  const total = res?.total_days ?? perPerson.reduce((s: number, p: { days: number }) => s + p.days, 0);
  return { total: Number(total), perPerson, perProject: res?.per_destination ? perProject : [], perDestination };
}

/* ------------------------------------------------------------------ balances */
export type BalanceN = LeaveBalance & { leave_type_name?: string };

/* ------------------------------------------------------------------ schedule */
export interface DayN {
  date: ISODate;
  capacity: number;
  load: number;
  weekly_off: boolean;
  tasks: { task_id: ID; project_id: ID; name: string; allocation: number }[];
  leave: { leave_id: ID | null; leave_type_id: ID; half_day: 'none' | 'first' | 'second' } | null;
  holiday: string | null;
  loans: { loan_id: ID | null; allocation_pct: number; destination: string }[];
}

export function scheduleDays(res: PersonSchedule | Loose | undefined): DayN[] {
  return (res?.days ?? []).map((d: Loose): DayN => ({
    date: d.date,
    capacity: Number(d.capacity ?? 0),
    load: Number(d.load ?? 0),
    weekly_off: !!d.weekly_off,
    tasks: (d.tasks ?? []).map((t: Loose) => ({ ...t, allocation: Number(t.allocation ?? 1) })),
    leave: d.leave ? { leave_id: d.leave.leave_id ?? d.leave.id ?? null, leave_type_id: d.leave.leave_type_id, half_day: d.leave.half_day ?? 'none' } : null,
    holiday: d.holiday == null ? null : typeof d.holiday === 'string' ? d.holiday : d.holiday.name ?? 'Holiday',
    loans: (d.loans ?? []).map((l: Loose) => ({
      loan_id: l.loan_id ?? l.id ?? null,
      allocation_pct: Number(l.allocation_pct ?? 0),
      destination: l.destination ?? l.destination_label ?? (l.destination_project_id ? `Project #${l.destination_project_id}` : 'Elsewhere'),
    })),
  }));
}

export const isOverloaded = (d: Pick<DayN, 'capacity' | 'load'>) => d.load > d.capacity + 0.01;

/** Group/person colour helpers */
export function loadTone(load: number, capacity: number): 'empty' | 'off' | 'light' | 'ok' | 'full' | 'over' {
  if (capacity <= 0) return load > 0 ? 'over' : 'off';
  if (load <= 0) return 'empty';
  if (load > capacity + 0.01) return 'over';
  const r = load / capacity;
  if (r >= 0.95) return 'full';
  if (r >= 0.5) return 'ok';
  return 'light';
}
