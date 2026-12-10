/**
 * Reports data layer (workstream E).
 *
 * The real backend (workstream A) returns richer, flatter report payloads than the
 * shapes in `src/api/types.ts` (which the mock layer implements). Rather than edit
 * the shared API module (owned by B), this file defines the normalised shapes the
 * report screens use and converts *either* payload into them. See DECISIONS.md.
 */
import { useQuery } from '@tanstack/react-query';
import { http } from '@/api/client';
import { qk } from '@/api';
import type { Health, ID, ISODate, ProjectStatus, TaskStatus } from '@/api/types';

/* ----------------------------------------------------------------- types */
export interface RTask {
  task_id: ID;
  name: string;
  wbs: string | null;
  path: string[];
  assignee_id: ID | null;
  assignee_name: string | null;
  start: ISODate | null;
  end: ISODate | null;
  percent: number;
  planned_percent: number;
  variance: number;
  status: TaskStatus | null;
  is_critical: boolean;
  slack_days: number | null;
}
export interface RPhase { task_id: ID; name: string; percent: number; planned_percent: number; start: ISODate | null; end: ISODate | null; health: Health | null }
export interface RPerson {
  person_id: ID; name: string; color: string | null;
  task_count: number; done_count: number | null;
  /** effort weight (≈ working days at 100 %) */
  weight: number; done_days: number; planned_days: number | null; percent: number;
}
export interface RMilestone { task_id: ID; name: string; date: ISODate | null; percent: number; done: boolean; late: boolean; is_critical: boolean; slack_days: number | null }
export interface RLeaveImpact { leave_id: ID | null; person_id: ID; name: string; leave_type: string; start: ISODate; end: ISODate; days: number }
export interface RLoanImpact { loan_id: ID | null; person_id: ID; name: string; start: ISODate; end: ISODate; allocation_pct: number; destination: string; destination_project_id: ID | null; days: number }
export interface RBurnup { week: ISODate; actual: number | null; planned: number }

export interface ProjectReportData {
  project_id: ID;
  name: string;
  code: string;
  color: string;
  status: ProjectStatus;
  start: ISODate | null;
  end: ISODate | null;
  target_end_date: ISODate | null;
  days_to_target: number | null;
  forecast_slip_days: number | null;
  percent: number;
  planned_percent: number;
  variance: number;
  health: Health;
  task_count: number | null;
  leaf_count: number | null;
  done_count: number | null;
  burnup: RBurnup[];
  phases: RPhase[];
  late_tasks: RTask[];
  at_risk: RTask[];
  per_person: RPerson[];
  milestones: RMilestone[];
  leave_impact: RLeaveImpact[];
  loan_impact: RLoanImpact[];
  leave_days: number;
  loan_days: number;
}

export interface PortfolioProject {
  project_id: ID; name: string; code: string; color: string; status: ProjectStatus;
  start: ISODate | null; end: ISODate | null; target_end_date: ISODate | null; days_to_target: number | null;
  percent: number; planned_percent: number; variance: number; health: Health;
  task_count: number | null; late_count: number | null; critical_count: number | null;
}
export interface PortfolioData {
  as_of: ISODate | null;
  kpis: {
    project_count: number; active_projects: number; avg_percent: number; avg_planned_percent: number;
    on_track: number; at_risk: number; late: number; late_tasks: number; overloaded_people: number; people_on_leave_this_week: number | null;
  };
  projects: PortfolioProject[];
  overloaded_people: { person_id: ID; name: string; days: number | null; first_day: ISODate | null }[];
}

export interface WorkloadData {
  from: ISODate;
  to: ISODate;
  dates: ISODate[];
  people: { person_id: ID; name: string; cells: { capacity: number; load: number }[] }[];
}

/* ----------------------------------------------------------- normalisers */
/* eslint-disable @typescript-eslint/no-explicit-any */
const num = (v: any, d = 0): number => (typeof v === 'number' && Number.isFinite(v) ? v : d);
const numOrNull = (v: any): number | null => (typeof v === 'number' && Number.isFinite(v) ? v : null);
const arr = (v: any): any[] => (Array.isArray(v) ? v : []);

function healthOf(v: number, end: ISODate | null, percent: number, given?: any): Health {
  if (given === 'on_track' || given === 'at_risk' || given === 'late') return given;
  const today = new Date().toISOString().slice(0, 10);
  if (v < -15 || (end && end < today && percent < 100)) return 'late';
  if (v < -5) return 'at_risk';
  return 'on_track';
}

function normTask(t: any): RTask {
  const percent = num(t.percent);
  const planned = num(t.planned_percent);
  return {
    task_id: t.task_id ?? t.id,
    name: t.name ?? '—',
    wbs: t.wbs ?? null,
    path: arr(t.path),
    assignee_id: t.assignee_id ?? null,
    assignee_name: t.assignee_name ?? null,
    start: t.start ?? null,
    end: t.end ?? null,
    percent,
    planned_percent: planned,
    variance: num(t.variance, percent - planned),
    status: t.status ?? null,
    is_critical: !!t.is_critical,
    slack_days: numOrNull(t.slack_days),
  };
}

export function normalizeProjectReport(raw: any): ProjectReportData {
  const p = raw.project ?? {}; // mock nests the project
  const percent = num(raw.percent);
  const planned = num(raw.planned_percent);
  const variance = num(raw.variance, percent - planned);
  const end = raw.end ?? p.computed_end ?? null;
  const leave_impact: RLeaveImpact[] = arr(raw.leave_impact).map((l) => ({
    leave_id: l.leave_id ?? null, person_id: l.person_id, name: l.name ?? '', leave_type: l.leave_type ?? 'Leave',
    start: l.start, end: l.end, days: num(l.days),
  }));
  const loan_impact: RLoanImpact[] = arr(raw.loan_impact).map((l) => ({
    loan_id: l.loan_id ?? null, person_id: l.person_id, name: l.name ?? '', start: l.start, end: l.end,
    allocation_pct: num(l.allocation_pct), destination_project_id: l.destination_project_id ?? null, destination: l.destination_label ?? l.destination ?? (l.destination_project_id ? `Project #${l.destination_project_id}` : 'Elsewhere'),
    days: num(l.days),
  }));
  return {
    project_id: raw.project_id ?? p.id,
    name: raw.name ?? p.name ?? 'Project',
    code: raw.code ?? p.code ?? '',
    color: raw.color ?? p.color ?? '#64748B',
    status: raw.status ?? p.status ?? 'active',
    start: raw.start ?? p.computed_start ?? p.start_date ?? null,
    end,
    target_end_date: raw.target_end_date ?? p.target_end_date ?? null,
    days_to_target: numOrNull(raw.days_to_target),
    forecast_slip_days: numOrNull(raw.forecast_slip_days),
    percent,
    planned_percent: planned,
    variance,
    health: healthOf(variance, end, percent, raw.health),
    task_count: numOrNull(raw.task_count ?? p.task_count),
    leaf_count: numOrNull(raw.leaf_count),
    done_count: numOrNull(raw.done_count),
    burnup: arr(raw.burnup).map((b) => ({ week: b.week, actual: numOrNull(b.actual), planned: num(b.planned) })),
    phases: arr(raw.phases).map((ph) => ({
      task_id: ph.task_id, name: ph.name, percent: num(ph.percent), planned_percent: num(ph.planned_percent),
      start: ph.start ?? null, end: ph.end ?? null, health: ph.health ?? null,
    })),
    late_tasks: arr(raw.late_tasks).map(normTask),
    at_risk: arr(raw.at_risk).map(normTask),
    per_person: arr(raw.per_person).map((x) => {
      const weight = num(x.weight ?? x.effort_days);
      const pc = num(x.percent);
      return {
        person_id: x.person_id, name: x.name ?? '?', color: x.color ?? null,
        task_count: num(x.task_count ?? x.tasks), done_count: numOrNull(x.done_count),
        weight, done_days: num(x.done_days, (weight * pc) / 100), planned_days: numOrNull(x.planned_days), percent: pc,
      };
    }),
    milestones: arr(raw.milestones).map((m) => ({
      task_id: m.task_id, name: m.name, date: m.date ?? null, percent: num(m.percent, m.done ? 100 : 0), done: !!m.done,
      late: m.late ?? (!m.done && !!m.date && m.date < new Date().toISOString().slice(0, 10)),
      is_critical: !!m.is_critical, slack_days: numOrNull(m.slack_days),
    })),
    leave_impact,
    loan_impact,
    leave_days: num(raw.leave_days, leave_impact.reduce((s, l) => s + l.days, 0)),
    loan_days: num(raw.loan_days, loan_impact.reduce((s, l) => s + l.days, 0)),
  };
}

export function normalizePortfolio(raw: any): PortfolioData {
  const projects: PortfolioProject[] = arr(raw.projects).map((x) => {
    const p = x.project ?? x; // mock nests the project
    const percent = num(x.percent ?? p.percent);
    const planned = num(x.planned_percent ?? p.planned_percent);
    const variance = num(x.variance, percent - planned);
    const end = x.end ?? x.computed_end ?? p.computed_end ?? null;
    return {
      project_id: x.project_id ?? p.id,
      name: p.name, code: p.code ?? '', color: p.color ?? '#64748B', status: p.status ?? 'active',
      start: x.start ?? p.computed_start ?? p.start_date ?? null, end,
      target_end_date: x.target_end_date ?? p.target_end_date ?? null,
      days_to_target: numOrNull(x.days_to_target),
      percent, planned_percent: planned, variance, health: healthOf(variance, end, percent, x.health ?? p.health),
      task_count: numOrNull(x.task_count ?? p.task_count), late_count: numOrNull(x.late_count), critical_count: numOrNull(x.critical_count),
    };
  });
  const k = raw.kpis;
  const t = raw.totals ?? {};
  const avg = (f: (p: PortfolioProject) => number) => (projects.length ? projects.reduce((s, p) => s + f(p), 0) / projects.length : 0);
  return {
    as_of: raw.as_of ?? null,
    kpis: k
      ? {
          project_count: num(k.project_count), active_projects: num(k.active_projects), avg_percent: num(k.avg_percent),
          avg_planned_percent: num(k.avg_planned_percent), on_track: num(k.on_track), at_risk: num(k.at_risk), late: num(k.late),
          late_tasks: num(k.late_tasks), overloaded_people: num(k.overloaded_people), people_on_leave_this_week: numOrNull(k.people_on_leave_this_week),
        }
      : {
          project_count: num(t.projects, projects.length), active_projects: num(t.active), avg_percent: avg((p) => p.percent),
          avg_planned_percent: avg((p) => p.planned_percent), on_track: num(t.on_track), at_risk: num(t.at_risk), late: num(t.late),
          late_tasks: num(t.overdue_tasks), overloaded_people: num(t.overloaded_people), people_on_leave_this_week: null,
        },
    projects,
    overloaded_people: arr(raw.overloaded_people).map((o) => ({ person_id: o.person_id, name: o.name, days: numOrNull(o.days), first_day: o.first_day ?? null })),
  };
}

export function normalizeWorkload(raw: any): WorkloadData {
  const dates: ISODate[] = arr(raw.dates);
  return {
    from: raw.from ?? raw.start ?? dates[0],
    to: raw.to ?? raw.end ?? dates[dates.length - 1],
    dates,
    people: arr(raw.people).map((p) => ({
      person_id: p.person_id,
      name: p.name,
      // real API: { [date]: cell }; mock: cell[] aligned with dates
      cells: Array.isArray(p.days)
        ? p.days.map((c: any) => ({ capacity: num(c?.capacity), load: num(c?.load) }))
        : dates.map((d) => ({ capacity: num(p.days?.[d]?.capacity), load: num(p.days?.[d]?.load) })),
    })),
  };
}
/* eslint-enable @typescript-eslint/no-explicit-any */

/* ----------------------------------------------------------------- hooks */
export function usePortfolioReport() {
  return useQuery({ queryKey: qk.portfolio, queryFn: async () => normalizePortfolio(await http.get('/reports/portfolio')) });
}

export function useProjectReport(id: ID | null | undefined) {
  return useQuery({
    queryKey: qk.projectReport(id ?? 0),
    queryFn: async () => normalizeProjectReport(await http.get(`/reports/project/${id}`)),
    enabled: id != null && Number.isFinite(id),
  });
}

export interface WorkloadFilters { from: ISODate; to: ISODate; groupId?: ID | null; projectId?: ID | null }
export function useWorkload({ from, to, groupId, projectId }: WorkloadFilters) {
  return useQuery({
    queryKey: [...qk.workload(from, to), { groupId: groupId ?? null, projectId: projectId ?? null }],
    queryFn: async () => normalizeWorkload(await http.get('/workload', { from, to, group_id: groupId ?? undefined, project_id: projectId ?? undefined })),
    placeholderData: (prev) => prev,
  });
}
