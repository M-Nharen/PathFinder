import type { ID } from './types';

/** Central TanStack Query keys so features invalidate consistently. */
export const qk = {
  me: ['auth', 'me'] as const,
  projects: ['projects'] as const,
  project: (id: ID) => ['projects', id] as const,
  projectTasks: (id: ID) => ['projects', id, 'tasks'] as const,
  gantt: (id: ID) => ['projects', id, 'gantt'] as const,
  taskHistory: (id: ID) => ['tasks', id, 'history'] as const,
  people: ['people'] as const,
  person: (id: ID) => ['people', id] as const,
  personSchedule: (id: ID, from: string, to: string) => ['people', id, 'schedule', from, to] as const,
  personSummary: (id: ID) => ['people', id, 'summary'] as const,
  workload: (from: string, to: string) => ['workload', from, to] as const,
  groups: ['groups'] as const,
  holidays: (params: object = {}) => ['holidays', params] as const,
  leaveTypes: ['leave-types'] as const,
  leave: (params: object = {}) => ['leave', params] as const,
  leaveBalances: (year: number) => ['leave', 'balances', year] as const,
  loans: (params: object = {}) => ['loans', params] as const,
  loanSummary: (from: string, to: string) => ['loans', 'summary', from, to] as const,
  progressWeek: (week: string) => ['progress', 'week', week] as const,
  portfolio: ['reports', 'portfolio'] as const,
  projectReport: (id: ID) => ['reports', 'project', id] as const,
  search: (q: string) => ['search', q] as const,
  settings: ['settings'] as const,
};
