/**
 * Demo data mirroring backend/app/seed.py's shape: 2 projects (~40 tasks, 3 levels),
 * 8 people, 2 calendar groups, holidays, leave types/leave, loans and 6 weeks of
 * progress logs. Dates are relative to "today" so the demo always looks live.
 */
import { addDaysISO, mondayOf, todayISO } from '@/lib/dates';
import { initials } from '@/lib/format';
import type { Task } from '../types';
import { type MockDB, nowStamp } from './db';
import { plannedLeafPercent, scheduleProject } from './engine';

interface TaskSpec {
  key?: string;
  name: string;
  d?: number; // duration days
  a?: number; // person index (1-based)
  alloc?: number;
  ms?: boolean;
  seq?: boolean;
  after?: string[]; // FS deps by key
  ss?: [string, number][]; // SS deps with lag
  pri?: Task['priority'];
  kids?: TaskSpec[];
}

const PEOPLE = [
  ['E-1001', 'Amara Okafor', 'Engineering Lead', '#2DD4BF'],
  ['E-1002', 'Liam Chen', 'Backend Engineer', '#60A5FA'],
  ['E-1003', 'Sofia Rossi', 'Product Designer', '#F472B6'],
  ['E-1004', 'Noah Haddad', 'Frontend Engineer', '#A78BFA'],
  ['E-1005', 'Priya Nair', 'QA Engineer', '#F59E0B'],
  ['E-1006', 'Mateo García', 'DevOps Engineer', '#34D399'],
  ['E-1007', 'Hana Suzuki', 'Product Manager', '#FB7185'],
  ['E-1008', 'Yusuf Al-Amin', 'Mobile Engineer', '#38BDF8'],
] as const;

const ATLAS: TaskSpec[] = [
  { key: 'disc', name: 'Discovery', a: 7, seq: true, kids: [
    { key: 'int', name: 'Stakeholder interviews', d: 4, a: 7 },
    { key: 'req', name: 'Requirements & scope', d: 5, a: 7 },
    { key: 'ms1', name: 'Scope sign-off', ms: true, pri: 'high' },
  ] },
  { key: 'des', name: 'Design', a: 3, kids: [
    { key: 'ux', name: 'UX flows & wireframes', d: 6, a: 3, after: ['req'] },
    { key: 'ui', name: 'Visual design system', d: 8, a: 3, after: ['ux'] },
    { key: 'proto', name: 'Clickable prototype', d: 4, a: 4, alloc: 50, ss: [['ui', 3]] },
  ] },
  { key: 'build', name: 'Build', a: 1, kids: [
    { key: 'be', name: 'Backend services', a: 2, kids: [
      { key: 'schema', name: 'Data model & migrations', d: 4, a: 2, after: ['ms1'], pri: 'high' },
      { key: 'api', name: 'REST API endpoints', d: 10, a: 2, after: ['schema'], pri: 'high' },
      { key: 'authz', name: 'Auth & permissions', d: 5, a: 1, after: ['schema'] },
      { key: 'search', name: 'Search indexing', d: 6, a: 2, alloc: 50, after: ['api'] },
    ] },
    { key: 'fe', name: 'Frontend', a: 4, kids: [
      { key: 'shell', name: 'App shell & routing', d: 5, a: 4, after: ['ux'] },
      { key: 'screens', name: 'Core screens', d: 12, a: 4, after: ['shell', 'ui'], pri: 'high' },
      { key: 'charts', name: 'Dashboards & charts', d: 6, a: 4, after: ['api'] },
    ] },
    { key: 'ops', name: 'Infrastructure', a: 6, kids: [
      { key: 'ci', name: 'CI/CD pipeline', d: 4, a: 6, after: ['ms1'] },
      { key: 'envs', name: 'Staging & prod environments', d: 5, a: 6, after: ['ci'] },
      { key: 'obs', name: 'Monitoring & alerting', d: 3, a: 6, after: ['envs'] },
    ] },
  ] },
  { key: 'qa', name: 'Quality', a: 5, kids: [
    { key: 'tp', name: 'Test plan', d: 3, a: 5, after: ['req'] },
    { key: 'e2e', name: 'End-to-end test suite', d: 8, a: 5, after: ['screens'] },
    { key: 'uat', name: 'User acceptance testing', d: 5, a: 7, after: ['e2e', 'charts'], pri: 'critical' },
  ] },
  { key: 'launch', name: 'Launch', a: 7, seq: true, kids: [
    { key: 'docs', name: 'Docs & release notes', d: 3, a: 7 },
    { key: 'golive', name: 'Go-live', ms: true, a: 1, after: ['uat', 'obs'], pri: 'critical' },
  ] },
];

const HARBOR: TaskSpec[] = [
  { key: 'h-plan', name: 'Planning', a: 7, kids: [
    { key: 'h-brief', name: 'Product brief', d: 3, a: 7 },
    { key: 'h-arch', name: 'Mobile architecture', d: 4, a: 8, after: ['h-brief'] },
    { key: 'h-kick', name: 'Kickoff', ms: true, after: ['h-arch'] },
  ] },
  { key: 'h-design', name: 'Design', a: 3, kids: [
    { key: 'h-onb', name: 'Onboarding flow', d: 5, a: 3, alloc: 50, after: ['h-kick'] },
    { key: 'h-nav', name: 'Navigation & IA', d: 4, a: 3, alloc: 50, after: ['h-kick'] },
  ] },
  { key: 'h-dev', name: 'Development', a: 8, kids: [
    { key: 'h-ios', name: 'iOS app', a: 8, seq: true, kids: [
      { key: 'h-ios1', name: 'Auth & onboarding', d: 6, a: 8, after: ['h-onb'] },
      { key: 'h-ios2', name: 'Booking flow', d: 8, a: 8 },
      { key: 'h-ios3', name: 'Push notifications', d: 3, a: 8 },
    ] },
    { key: 'h-and', name: 'Android app', a: 4, kids: [
      { key: 'h-and1', name: 'Auth & onboarding', d: 6, a: 4, alloc: 50, after: ['h-onb'] },
      { key: 'h-and2', name: 'Booking flow', d: 8, a: 4, alloc: 50, after: ['h-and1'] },
    ] },
    { key: 'h-api', name: 'Mobile API gateway', d: 7, a: 2, alloc: 50, after: ['h-arch'] },
  ] },
  { key: 'h-rel', name: 'Release', a: 5, kids: [
    { key: 'h-beta', name: 'Beta testing', d: 6, a: 5, after: ['h-ios2', 'h-and2'] },
    { key: 'h-store', name: 'App store submission', d: 2, a: 6, after: ['h-beta'] },
    { key: 'h-launch', name: 'Public launch', ms: true, after: ['h-store'], pri: 'critical' },
  ] },
];

export function buildSeed(): MockDB {
  const today = todayISO();
  const thisMon = mondayOf(today);
  const year = Number(today.slice(0, 4));
  const now = nowStamp();
  const db: MockDB = {
    seq: 0, password: 'admin', projects: [], tasks: [], dependencies: [], people: [], groups: [], personGroups: [],
    holidays: [], leaveTypes: [], leaveQuotas: [], leaves: [], loans: [], progress: [],
    settings: {
      theme_default: 'midnight', week_start: 1, date_format: 'd MMM yyyy', hours_per_day: 8,
      company_name: 'Northwind Labs', company_logo: null, default_weekly_off: [5, 6],
    },
  };
  const ts = () => ({ id: ++db.seq, created_at: now, updated_at: now });

  // groups
  const london = { ...ts(), name: 'London HQ', color: '#60A5FA', description: 'UK office — Sat/Sun weekend', weekly_off: [5, 6] };
  const dubai = { ...ts(), name: 'Dubai Studio', color: '#F59E0B', description: 'UAE office — Sat/Sun weekend, local holidays', weekly_off: [5, 6] };
  db.groups.push(london, dubai);

  // people
  PEOPLE.forEach(([emp, name, role, color], i) => {
    const p = { ...ts(), employee_no: emp, name, email: `${name.split(' ')[0].toLowerCase()}@northwind.example`, role_title: role, color, avatar_initials: initials(name), active: true, daily_hours: 8 };
    db.people.push(p);
    db.personGroups.push({ person_id: p.id, group_id: i < 5 ? london.id : dubai.id });
  });
  const P = (i: number) => db.people[i - 1].id;

  // holidays (this year + next)
  for (const y of [year, year + 1]) {
    for (const [md, name] of [['01-01', "New Year's Day"], ['12-25', 'Christmas Day'], ['12-26', 'Boxing Day'], ['05-04', 'Early May bank holiday'], ['08-31', 'Summer bank holiday']] as const)
      db.holidays.push({ ...ts(), date: `${y}-${md}`, name, group_id: london.id });
    for (const [md, name] of [['01-01', "New Year's Day"], ['12-02', 'National Day'], ['12-03', 'National Day holiday']] as const)
      db.holidays.push({ ...ts(), date: `${y}-${md}`, name, group_id: dubai.id });
  }
  // a recent company offsite day so shading is visible near today
  db.holidays.push({ ...ts(), date: addDaysISO(thisMon, -10), name: 'Company offsite', group_id: london.id });

  // leave types
  const annual = { ...ts(), name: 'Annual leave', color: '#2DD4BF', annual_quota_days: 25, paid: true };
  const sick = { ...ts(), name: 'Sick leave', color: '#F87171', annual_quota_days: 10, paid: true };
  const training = { ...ts(), name: 'Training', color: '#A78BFA', annual_quota_days: 5, paid: true };
  const unpaid = { ...ts(), name: 'Unpaid leave', color: '#94A3B8', annual_quota_days: 0, paid: false };
  db.leaveTypes.push(annual, sick, training, unpaid);
  db.leaveQuotas.push({ id: ++db.seq, person_id: P(1), leave_type_id: annual.id, year, quota_days: 28 });

  // leave
  const leave = (pi: number, type: number, s: number, e: number, half: 'none' | 'first' | 'second' = 'none', note: string | null = null) =>
    db.leaves.push({ ...ts(), person_id: P(pi), leave_type_id: type, start_date: addDaysISO(thisMon, s), end_date: addDaysISO(thisMon, e), half_day: half, note });
  leave(3, annual.id, -21, -17, 'none', 'Family trip');
  leave(2, sick.id, -8, -8);
  leave(4, annual.id, 2, 2, 'second', 'Dentist');
  leave(5, training.id, 7, 8, 'none', 'ISTQB course');
  leave(1, annual.id, 14, 18, 'none', 'Winter break');
  leave(8, annual.id, 21, 25);
  leave(6, unpaid.id, -35, -33);

  // projects
  const atlas = { ...ts(), name: 'Atlas Platform Relaunch', code: 'ATL', description: 'Rebuild of the customer platform with a new design system, API and observability.', color: '#2DD4BF', start_date: addDaysISO(thisMon, -56), target_end_date: addDaysISO(thisMon, 42), status: 'active' as const };
  const harbor = { ...ts(), name: 'Harbor Mobile App', code: 'HRB', description: 'Native iOS and Android booking app with a shared API gateway.', color: '#A78BFA', start_date: addDaysISO(thisMon, -35), target_end_date: addDaysISO(thisMon, 35), status: 'active' as const };
  db.projects.push(atlas, harbor);

  // loans
  db.loans.push({ ...ts(), person_id: P(2), start_date: addDaysISO(thisMon, -14), end_date: addDaysISO(thisMon, 11), allocation_pct: 50, destination_project_id: harbor.id, destination_label: null, reason: 'API gateway support' });
  db.loans.push({ ...ts(), person_id: P(6), start_date: addDaysISO(thisMon, 14), end_date: addDaysISO(thisMon, 18), allocation_pct: 100, destination_project_id: null, destination_label: 'Security audit (Group IT)', reason: 'Annual infrastructure audit' });

  // tasks
  const keys = new Map<string, number>();
  const pending: { succ: number; spec: TaskSpec }[] = [];
  const addTasks = (projectId: number, specs: TaskSpec[], parent: number | null) => {
    specs.forEach((s, i) => {
      const t: Task = {
        ...ts(), project_id: projectId, parent_id: parent, name: s.name, description: null, sort_order: i,
        assignee_id: s.a ? P(s.a) : null, allocation_pct: s.alloc ?? 100,
        duration_days: s.kids ? null : s.ms ? 0 : (s.d ?? 1), pinned_start: null, pinned_end: null, weight: null,
        is_milestone: !!s.ms, sequential_children: !!s.seq, status: 'not_started', priority: s.pri ?? 'med', color: null,
        computed_start: null, computed_end: null, is_critical: false, slack_days: null, conflict: null,
      };
      db.tasks.push(t);
      if (s.key) keys.set(s.key, t.id);
      pending.push({ succ: t.id, spec: s });
      if (s.kids) addTasks(projectId, s.kids, t.id);
    });
  };
  addTasks(atlas.id, ATLAS, null);
  addTasks(harbor.id, HARBOR, null);
  for (const { succ, spec } of pending) {
    for (const k of spec.after ?? []) db.dependencies.push({ ...ts(), predecessor_id: keys.get(k)!, successor_id: succ, type: 'FS', lag_days: 0 });
    for (const [k, lag] of spec.ss ?? []) db.dependencies.push({ ...ts(), predecessor_id: keys.get(k)!, successor_id: succ, type: 'SS', lag_days: lag });
  }
  // a pinned task with a conflict for demo purposes
  const obs = db.tasks.find((t) => t.id === keys.get('obs'))!;
  scheduleProject(db, atlas.id);
  scheduleProject(db, harbor.id);
  if (obs.computed_start) obs.pinned_start = addDaysISO(obs.computed_start, -3);
  scheduleProject(db, atlas.id);

  // progress logs: 6 weeks, mostly tracking plan with some slippage
  const leaves = db.tasks.filter((t) => !db.tasks.some((c) => c.parent_id === t.id));
  const slip: Record<number, number> = {};
  leaves.forEach((t, i) => { slip[t.id] = [1, 0.95, 0.8, 1.05, 0.7, 0.9, 1, 0.6][i % 8]; });
  for (let w = 6; w >= 1; w--) {
    const week = addDaysISO(thisMon, -7 * w);
    const friday = addDaysISO(week, 4);
    for (const t of leaves) {
      const plan = plannedLeafPercent(t, friday);
      if (plan <= 0) continue;
      const prev = db.progress.filter((p) => p.task_id === t.id).at(-1)?.percent_complete ?? 0;
      let pc = Math.round(Math.min(100, plan * slip[t.id]) / 5) * 5;
      if (t.is_milestone) pc = plan >= 100 ? 100 : 0;
      pc = Math.max(prev, pc);
      if (pc === prev && prev > 0) continue;
      db.progress.push({ ...ts(), task_id: t.id, week_start: week, percent_complete: pc, delta_entered: w % 2 ? pc - prev : null, note: pc === 100 ? 'Completed' : null, logged_at: addDaysISO(week, 4) + 'T16:30:00Z' });
    }
  }
  for (const t of leaves) {
    const pc = db.progress.filter((p) => p.task_id === t.id).at(-1)?.percent_complete ?? 0;
    t.status = pc >= 100 ? 'done' : pc > 0 ? 'in_progress' : 'not_started';
  }
  const blocked = db.tasks.find((t) => t.id === keys.get('h-api'));
  if (blocked) blocked.status = 'blocked';
  return db;
}
