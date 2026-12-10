/**
 * Typed contract for the PathFinder REST API (SPEC §3 + §5).
 * All dates are ISO `YYYY-MM-DD`; timestamps are ISO datetimes.
 */
export type ISODate = string;
export type ISODateTime = string;
export type ID = number;

export interface Timestamps {
  id: ID;
  created_at: ISODateTime;
  updated_at: ISODateTime;
}

export interface ApiErrorBody {
  detail: string;
  code: string;
}

/* ------------------------------------------------------------------ auth */
export interface LoginRequest { password: string; remember: boolean }
export interface MeResponse { is_admin: boolean }
export interface ChangePasswordRequest { old: string; new: string }

/* -------------------------------------------------------------- projects */
export type ProjectStatus = 'planning' | 'active' | 'on_hold' | 'done' | 'archived';
export type Health = 'on_track' | 'at_risk' | 'late';

export interface Project extends Timestamps {
  name: string;
  code: string;
  description: string | null;
  color: string;
  start_date: ISODate;
  target_end_date: ISODate | null;
  status: ProjectStatus;
  /** Computed/denormalised fields the list endpoint returns for cards. */
  computed_end?: ISODate | null;
  percent?: number;
  planned_percent?: number;
  health?: Health;
  task_count?: number;
  member_ids?: ID[];
  next_milestone?: { task_id: ID; name: string; date: ISODate } | null;
}
export interface ProjectInput {
  name: string;
  code: string;
  description?: string | null;
  color?: string;
  start_date: ISODate;
  target_end_date?: ISODate | null;
  status?: ProjectStatus;
}

/* ----------------------------------------------------------------- tasks */
export type TaskStatus = 'not_started' | 'in_progress' | 'blocked' | 'done';
export type Priority = 'low' | 'med' | 'high' | 'critical';

export interface Task extends Timestamps {
  project_id: ID;
  parent_id: ID | null;
  name: string;
  description: string | null;
  sort_order: number;
  assignee_id: ID | null;
  allocation_pct: number;
  duration_days: number | null;
  pinned_start: ISODate | null;
  pinned_end: ISODate | null;
  weight: number | null;
  is_milestone: boolean;
  sequential_children: boolean;
  status: TaskStatus;
  priority: Priority;
  color: string | null;
  // computed by scheduler
  computed_start: ISODate | null;
  computed_end: ISODate | null;
  is_critical: boolean;
  slack_days: number | null;
  conflict: string | null;
}

/** Row returned by GET /projects/{id}/tasks */
export interface TaskRow extends Task {
  depth: number;
  has_children: boolean;
  effective_assignee_id: ID | null;
  percent: number;
  planned_percent: number;
}

export interface TaskInput {
  project_id: ID;
  parent_id?: ID | null;
  name: string;
  description?: string | null;
  sort_order?: number;
  assignee_id?: ID | null;
  allocation_pct?: number;
  duration_days?: number | null;
  pinned_start?: ISODate | null;
  pinned_end?: ISODate | null;
  weight?: number | null;
  is_milestone?: boolean;
  sequential_children?: boolean;
  status?: TaskStatus;
  priority?: Priority;
  color?: string | null;
}
export type TaskPatch = Partial<Omit<TaskInput, 'project_id'>>;
export interface TaskMoveRequest { parent_id: ID | null; sort_order: number }

export type DependencyType = 'FS' | 'SS';
export interface Dependency extends Timestamps {
  predecessor_id: ID;
  successor_id: ID;
  type: DependencyType;
  lag_days: number;
}
export interface DependencyInput {
  predecessor_id: ID;
  successor_id: ID;
  type: DependencyType;
  lag_days?: number;
}

export interface GanttResponse {
  tasks: TaskRow[];
  dependencies: Dependency[];
  range: { start: ISODate; end: ISODate };
  critical_ids: ID[];
  /** Optional extras for shading. */
  holidays?: { date: ISODate; name: string; group_id: ID }[];
}

export interface RescheduleResponse { updated: number; conflicts: { task_id: ID; conflict: string }[] }

/* ---------------------------------------------------------------- people */
export interface Person extends Timestamps {
  employee_no: string;
  name: string;
  email: string | null;
  role_title: string | null;
  color: string;
  avatar_initials: string;
  active: boolean;
  daily_hours: number;
  group_ids: ID[];
}
export interface PersonInput {
  employee_no: string;
  name: string;
  email?: string | null;
  role_title?: string | null;
  color?: string;
  active?: boolean;
  daily_hours?: number;
  group_ids?: ID[];
}

export interface ScheduleTask { task_id: ID; project_id: ID; name: string; allocation: number }
export interface ScheduleDay {
  date: ISODate;
  capacity: number;
  load: number;
  weekly_off: boolean;
  tasks: ScheduleTask[];
  leave: { leave_id: ID; leave_type_id: ID; half_day: HalfDay } | null;
  holiday: { name: string; group_id: ID } | null;
  loans: { loan_id: ID; allocation_pct: number; destination: string }[];
}
export interface PersonSchedule { person_id: ID; from: ISODate; to: ISODate; days: ScheduleDay[] }

export interface PersonSummaryTask {
  task_id: ID; project_id: ID; project_name: string; name: string;
  start: ISODate | null; end: ISODate | null; percent: number; status: TaskStatus;
}
export interface PersonSummary {
  person: Person;
  active_tasks: PersonSummaryTask[];
  upcoming: PersonSummaryTask[];
  overdue: PersonSummaryTask[];
  leave_balance: LeaveBalance[];
  loans: Loan[];
}

export interface WorkloadCell { capacity: number; load: number }
export interface WorkloadResponse {
  from: ISODate;
  to: ISODate;
  dates: ISODate[];
  people: { person_id: ID; name: string; days: WorkloadCell[] }[];
}

/* ------------------------------------------------------- groups/holidays */
export interface CalendarGroup extends Timestamps {
  name: string;
  color: string;
  description: string | null;
  weekly_off: number[];
  member_ids: ID[];
}
export interface CalendarGroupInput {
  name: string;
  color?: string;
  description?: string | null;
  weekly_off?: number[];
}
export interface Holiday extends Timestamps { date: ISODate; name: string; group_id: ID }
export interface HolidayInput { date: ISODate; name: string; group_id: ID }
export interface HolidayImportResult { imported: number; skipped: number; errors: string[] }

/* ----------------------------------------------------------------- leave */
export type HalfDay = 'none' | 'first' | 'second';
export interface LeaveType extends Timestamps { name: string; color: string; annual_quota_days: number; paid: boolean }
export interface LeaveTypeInput { name: string; color?: string; annual_quota_days?: number; paid?: boolean }
export interface Leave extends Timestamps {
  person_id: ID; leave_type_id: ID; start_date: ISODate; end_date: ISODate; half_day: HalfDay; note: string | null;
  /** working days consumed (computed) */
  days?: number;
}
export interface LeaveInput {
  person_id: ID; leave_type_id: ID; start_date: ISODate; end_date: ISODate; half_day?: HalfDay; note?: string | null;
}
export interface LeaveBalance {
  person_id: ID; leave_type_id: ID; year: number; quota: number; used: number; remaining: number;
}
export interface LeaveQuotaInput { person_id: ID; leave_type_id: ID; year: number; quota_days: number }

/* ----------------------------------------------------------------- loans */
export interface Loan extends Timestamps {
  person_id: ID; start_date: ISODate; end_date: ISODate; allocation_pct: number;
  destination_project_id: ID | null; destination_label: string | null; reason: string | null;
}
export interface LoanInput {
  person_id: ID; start_date: ISODate; end_date: ISODate; allocation_pct: number;
  destination_project_id?: ID | null; destination_label?: string | null; reason?: string | null;
}
export interface LoanSummary {
  from: ISODate; to: ISODate;
  per_project: { project_id: ID | null; label: string; days_lost: number }[];
  per_person: { person_id: ID; days_lost: number }[];
}

/* -------------------------------------------------------------- progress */
export interface ProgressLog extends Timestamps {
  task_id: ID; week_start: ISODate; percent_complete: number; delta_entered: number | null; note: string | null; logged_at: ISODateTime;
}
export interface WeekProgressRow {
  task_id: ID; project_id: ID; project_name: string; name: string; path: string[];
  assignee_id: ID | null; start: ISODate; end: ISODate;
  current_percent: number; planned_percent: number; status: TaskStatus;
  last_log: ProgressLog | null;
  /** log for the requested week, if any */
  week_log: ProgressLog | null;
}
export interface WeekProgressResponse { week_start: ISODate; rows: WeekProgressRow[] }
export interface ProgressEntry { task_id: ID; week_start: ISODate; percent_complete?: number; delta?: number; note?: string | null }
export interface ProgressPutResponse { saved: ProgressLog[] }

/* --------------------------------------------------------------- reports */
export interface BurnupPoint { week: ISODate; actual: number | null; planned: number }
export interface ReportTaskRef {
  task_id: ID; name: string; assignee_id: ID | null; end: ISODate | null; percent: number; planned_percent: number; variance: number;
}
export interface ProjectReport {
  project: Project;
  percent: number;
  planned_percent: number;
  variance: number;
  health: Health;
  days_to_target: number | null;
  burnup: BurnupPoint[];
  phases: { task_id: ID; name: string; percent: number; planned_percent: number }[];
  late_tasks: ReportTaskRef[];
  at_risk: ReportTaskRef[];
  per_person: { person_id: ID; name: string; tasks: number; effort_days: number; percent: number }[];
  milestones: { task_id: ID; name: string; date: ISODate | null; done: boolean; is_critical: boolean }[];
  leave_days: number;
  loan_days: number;
}
export interface PortfolioReport {
  projects: { project: Project; percent: number; planned_percent: number; variance: number; health: Health; computed_end: ISODate | null }[];
  totals: { projects: number; active: number; on_track: number; at_risk: number; late: number; tasks: number; overdue_tasks: number; people: number; overloaded_people: number };
}

/* ----------------------------------------------------------- search/etc */
export interface SearchResponse {
  projects: Pick<Project, 'id' | 'name' | 'code' | 'color'>[];
  tasks: { id: ID; name: string; project_id: ID; project_code: string }[];
  people: Pick<Person, 'id' | 'name' | 'employee_no' | 'color' | 'avatar_initials'>[];
}

export type DateFormat = 'yyyy-MM-dd' | 'dd/MM/yyyy' | 'MM/dd/yyyy' | 'd MMM yyyy';
export interface Settings {
  theme_default: string;
  week_start: 0 | 1; // 0 = Sunday, 1 = Monday (UI convention: date-fns weekStartsOn)
  date_format: DateFormat;
  hours_per_day: number;
  company_name: string;
  company_logo: string | null;
  default_weekly_off: number[];
  [key: string]: unknown;
}
