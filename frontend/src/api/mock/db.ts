import type {
  CalendarGroup, Dependency, Holiday, Leave, LeaveType, Loan, Person, ProgressLog, Project, Settings, Task,
} from '../types';

export interface LeaveQuotaRow { id: number; person_id: number; leave_type_id: number; year: number; quota_days: number }
export interface PersonGroupRow { person_id: number; group_id: number }

/** Raw tables, as the backend stores them (computed task fields are cached on Task). */
export interface MockDB {
  seq: number;
  password: string;
  projects: Project[];
  tasks: Task[];
  dependencies: Dependency[];
  people: Omit<Person, 'group_ids'>[];
  groups: Omit<CalendarGroup, 'member_ids'>[];
  personGroups: PersonGroupRow[];
  holidays: Holiday[];
  leaveTypes: LeaveType[];
  leaveQuotas: LeaveQuotaRow[];
  leaves: Leave[];
  loans: Loan[];
  progress: ProgressLog[];
  settings: Settings;
}

export const nowStamp = () => new Date().toISOString();

export function nextId(db: MockDB): number {
  db.seq += 1;
  return db.seq;
}

export function stamp<T extends object>(db: MockDB, row: T): T & { id: number; created_at: string; updated_at: string } {
  const now = nowStamp();
  return { ...row, id: nextId(db), created_at: now, updated_at: now };
}
