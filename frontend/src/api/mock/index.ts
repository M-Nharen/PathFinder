/**
 * In-browser mock of the REST API (SPEC §5). Enabled with VITE_USE_MOCK=1.
 * State lives in memory and is persisted to localStorage so edits survive reloads.
 * Admin password in mock mode: "admin".
 */
import { addDaysISO, eachDayISO, mondayOf, todayISO, weekdayMon0 } from '@/lib/dates';
import { initials } from '@/lib/format';
import type {
  BurnupPoint, CalendarGroup, Dependency, ID, ISODate, Leave, LeaveBalance, Person, PortfolioReport, ProgressEntry,
  ProgressLog, Project, ProjectReport, ReportTaskRef, ScheduleDay, Task, WeekProgressRow,
} from '../types';
import type { Method } from '../client';
import { type MockDB, nowStamp, stamp } from './db';
import {
  CycleError, capacity, countWorking, effectiveAssignee, health, holidayFor, isLeaf, leafPercent, leaveOn, loansOn,
  makeCtx, plannedLeafPercent, rollup, scheduleProject, taskRows, weeklyOffFor,
} from './engine';
import { buildSeed } from './seed';

const STORE_KEY = 'pf-mock-db-v1';
const ADMIN_KEY = 'pf-mock-admin';

let db: MockDB = load();

function load(): MockDB {
  try {
    const raw = typeof localStorage !== 'undefined' ? localStorage.getItem(STORE_KEY) : null;
    if (raw) return JSON.parse(raw) as MockDB;
  } catch {
    /* ignore */
  }
  const fresh = buildSeed();
  persist(fresh);
  return fresh;
}
function persist(d: MockDB = db) {
  try {
    localStorage.setItem(STORE_KEY, JSON.stringify(d));
  } catch {
    /* quota */
  }
}
const isAdmin = () => typeof localStorage !== 'undefined' && localStorage.getItem(ADMIN_KEY) === '1';

class HttpError extends Error {
  constructor(public status: number, public detail: string, public code = 'error') {
    super(detail);
  }
}
const notFound = (what = 'Resource') => new HttpError(404, `${what} not found`, 'not_found');
const bad = (detail: string) => new HttpError(422, detail, 'validation_error');

function json(status: number, body: unknown): Response {
  return new Response(body === undefined ? null : JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

type Ctx = { params: string[]; q: URLSearchParams; body: any };
type Handler = (c: Ctx) => unknown;
const routes: { method: Method; re: RegExp; fn: Handler; open?: boolean }[] = [];
const on = (method: Method, pattern: string, fn: Handler, open = false) =>
  routes.push({ method, re: new RegExp('^' + pattern.replace(/\{\w+\}/g, '([^/]+)') + '$'), fn, open });

const find = <T extends { id: number }>(list: T[], id: number | string, what?: string): T => {
  const r = list.find((x) => x.id === Number(id));
  if (!r) throw notFound(what);
  return r;
};
const patch = <T extends { updated_at: string }>(row: T, body: Partial<T>) => {
  Object.assign(row, body, { updated_at: nowStamp() });
  return row;
};
const remove = <T extends { id: number }>(list: T[], id: number) => {
  const i = list.findIndex((x) => x.id === id);
  if (i < 0) throw notFound();
  list.splice(i, 1);
};

/* ------------------------------------------------------------- helpers */
const personOut = (p: MockDB['people'][number]): Person => ({
  ...p,
  avatar_initials: initials(p.name),
  group_ids: db.personGroups.filter((g) => g.person_id === p.id).map((g) => g.group_id),
});
const groupOut = (g: MockDB['groups'][number]): CalendarGroup => ({
  ...g,
  member_ids: db.personGroups.filter((x) => x.group_id === g.id).map((x) => x.person_id),
});

function reschedule(projectId: number) {
  try {
    return scheduleProject(db, projectId);
  } catch (e) {
    if (e instanceof CycleError) throw new HttpError(409, e.message, 'dependency_cycle');
    throw e;
  }
}

function projectOut(p: Project): Project {
  const r = rollup(db, p.id);
  const tasks = db.tasks.filter((t) => t.project_id === p.id);
  const ends = tasks.map((t) => t.computed_end).filter(Boolean) as string[];
  const computed_end = ends.length ? ends.sort().at(-1)! : null;
  const variance = r.projectActual - r.projectPlanned;
  const ms = tasks
    .filter((t) => t.is_milestone && t.computed_end && t.computed_end >= todayISO() && leafPercent(db, t.id) < 100)
    .sort((a, b) => (a.computed_end! < b.computed_end! ? -1 : 1))[0];
  const ids = new Set(tasks.map((t) => effectiveAssignee(new Map(tasks.map((x) => [x.id, x])), t)).filter((x): x is number => x != null));
  return {
    ...p,
    computed_end,
    percent: round(r.projectActual),
    planned_percent: round(r.projectPlanned),
    health: health(variance, !!computed_end && computed_end < todayISO(), r.projectActual),
    task_count: tasks.length,
    member_ids: [...ids],
    next_milestone: ms ? { task_id: ms.id, name: ms.name, date: ms.computed_end! } : null,
  };
}
const round = (n: number) => Math.round(n * 10) / 10;

function leaveDays(l: Leave): number {
  const ctx = makeCtx(db);
  const off = weeklyOffFor(ctx, l.person_id);
  if (l.start_date === l.end_date && l.half_day !== 'none') return 0.5;
  return eachDayISO(l.start_date, l.end_date).filter((d) => !off.includes(weekdayMon0(d)) && !holidayFor(ctx, l.person_id, d)).length;
}

function balances(year: number): LeaveBalance[] {
  const out: LeaveBalance[] = [];
  for (const p of db.people) for (const lt of db.leaveTypes) {
    const q = db.leaveQuotas.find((x) => x.person_id === p.id && x.leave_type_id === lt.id && x.year === year);
    const quota = q ? q.quota_days : lt.annual_quota_days;
    const used = db.leaves
      .filter((l) => l.person_id === p.id && l.leave_type_id === lt.id && l.start_date.startsWith(String(year)))
      .reduce((s, l) => s + leaveDays(l), 0);
    out.push({ person_id: p.id, leave_type_id: lt.id, year, quota, used, remaining: quota - used });
  }
  return out;
}

function personDay(personId: number, d: ISODate, ctx = makeCtx(db)): ScheduleDay {
  const tasks: ScheduleDay['tasks'] = [];
  for (const proj of db.projects) {
    const all = db.tasks.filter((t) => t.project_id === proj.id);
    const byId = new Map(all.map((t) => [t.id, t]));
    for (const t of all) {
      if (!isLeaf(db, t.id) || !t.computed_start || !t.computed_end) continue;
      if (t.computed_start > d || t.computed_end < d) continue;
      if (effectiveAssignee(byId, t) !== personId) continue;
      tasks.push({ task_id: t.id, project_id: proj.id, name: t.name, allocation: t.allocation_pct / 100 });
    }
  }
  const cap = capacity(ctx, personId, d);
  const lv = leaveOn(ctx, personId, d);
  const weekly_off = weeklyOffFor(ctx, personId).includes(weekdayMon0(d));
  return {
    date: d,
    capacity: cap,
    load: cap === 0 && weekly_off ? 0 : tasks.reduce((s, t) => s + t.allocation, 0),
    weekly_off,
    tasks,
    leave: lv ? { leave_id: lv.id, leave_type_id: lv.leave_type_id, half_day: lv.half_day } : null,
    holiday: holidayFor(ctx, personId, d),
    loans: loansOn(ctx, personId, d).map((l) => ({
      loan_id: l.id,
      allocation_pct: l.allocation_pct,
      destination: l.destination_label ?? db.projects.find((p) => p.id === l.destination_project_id)?.name ?? '—',
    })),
  };
}

function rangeParams(q: URLSearchParams, defDays = 27) {
  const from = q.get('from') || mondayOf(todayISO());
  const to = q.get('to') || addDaysISO(from, defDays);
  return { from, to };
}

function overlapsRange<T extends { start_date: string; end_date: string }>(rows: T[], q: URLSearchParams) {
  const from = q.get('from');
  const to = q.get('to');
  const pid = q.get('person_id');
  return rows.filter((r) => (!pid || (r as any).person_id === Number(pid)) && (!from || r.end_date >= from) && (!to || r.start_date <= to));
}

function taskRef(t: Task, pct: number, planned: number): ReportTaskRef {
  const byId = new Map(db.tasks.filter((x) => x.project_id === t.project_id).map((x) => [x.id, x]));
  return { task_id: t.id, name: t.name, assignee_id: effectiveAssignee(byId, t), end: t.computed_end, percent: round(pct), planned_percent: round(planned), variance: round(pct - planned) };
}

function projectReport(id: number): ProjectReport {
  const p = find(db.projects, id, 'Project');
  const out = projectOut(p);
  const r = rollup(db, id);
  const tasks = db.tasks.filter((t) => t.project_id === id);
  const leaves = tasks.filter((t) => isLeaf(db, t.id));
  const today = todayISO();
  const variance = r.projectActual - r.projectPlanned;

  // burn-up by week
  const burnup: BurnupPoint[] = [];
  const end = out.computed_end ?? addDaysISO(p.start_date, 70);
  for (let w = mondayOf(p.start_date); w <= mondayOf(end); w = addDaysISO(w, 7)) {
    const fri = addDaysISO(w, 4);
    const planned = rollup(db, id, fri).projectPlanned;
    const actual = w <= today ? rollup(db, id, fri, w).projectActual : null;
    burnup.push({ week: w, actual: actual == null ? null : round(actual), planned: round(planned) });
  }
  const late_tasks = leaves
    .filter((t) => (t.computed_end! < today && r.actual.get(t.id)! < 100) || r.actual.get(t.id)! - r.planned.get(t.id)! < -15)
    .map((t) => taskRef(t, r.actual.get(t.id)!, r.planned.get(t.id)!));
  const lateIds = new Set(late_tasks.map((x) => x.task_id));
  const at_risk = leaves
    .filter((t) => !lateIds.has(t.id) && r.actual.get(t.id)! - r.planned.get(t.id)! < -5)
    .map((t) => taskRef(t, r.actual.get(t.id)!, r.planned.get(t.id)!));
  const byId = new Map(tasks.map((t) => [t.id, t]));
  const per = new Map<number, { tasks: number; effort: number; w: number; pw: number }>();
  for (const t of leaves) {
    const a = effectiveAssignee(byId, t);
    if (a == null) continue;
    const e = per.get(a) ?? { tasks: 0, effort: 0, w: 0, pw: 0 };
    const w = t.duration_days ?? 0;
    e.tasks++;
    e.effort += w;
    e.w += w;
    e.pw += w * r.actual.get(t.id)!;
    per.set(a, e);
  }
  const members = [...per.keys()];
  const from = p.start_date;
  const to = out.computed_end ?? today;
  const leave_days = db.leaves
    .filter((l) => members.includes(l.person_id) && l.end_date >= from && l.start_date <= to)
    .reduce((s, l) => s + leaveDays(l), 0);
  const loan_days = db.loans
    .filter((l) => members.includes(l.person_id) && l.end_date >= from && l.start_date <= to)
    .reduce((s, l) => s + (countWorking(l.start_date, l.end_date) * l.allocation_pct) / 100, 0);

  return {
    project: out,
    percent: round(r.projectActual),
    planned_percent: round(r.projectPlanned),
    variance: round(variance),
    health: out.health!,
    days_to_target: p.target_end_date ? countWorking(today, p.target_end_date) : null,
    burnup,
    phases: (r.kids.get(null) ?? []).sort((a, b) => a.sort_order - b.sort_order).map((t) => ({ task_id: t.id, name: t.name, percent: round(r.actual.get(t.id)!), planned_percent: round(r.planned.get(t.id)!) })),
    late_tasks,
    at_risk,
    per_person: [...per.entries()].map(([pid, e]) => ({ person_id: pid, name: db.people.find((x) => x.id === pid)?.name ?? '?', tasks: e.tasks, effort_days: e.effort, percent: round(e.w ? e.pw / e.w : 0) })),
    milestones: tasks.filter((t) => t.is_milestone).map((t) => ({ task_id: t.id, name: t.name, date: t.computed_end, done: leafPercent(db, t.id) >= 100, is_critical: t.is_critical })),
    leave_days,
    loan_days: round(loan_days),
  };
}

function wouldCycle(pred: number, succ: number): string[] | null {
  // DFS from succ along successor edges; reaching pred → cycle
  const edges = db.dependencies;
  const stack: number[][] = [[succ]];
  const seen = new Set<number>();
  while (stack.length) {
    const path = stack.pop()!;
    const cur = path[path.length - 1];
    if (cur === pred) return [pred, ...path].map((id) => db.tasks.find((t) => t.id === id)?.name ?? String(id));
    if (seen.has(cur)) continue;
    seen.add(cur);
    for (const e of edges) if (e.predecessor_id === cur) stack.push([...path, e.successor_id]);
  }
  return null;
}

function descendants(id: number): number[] {
  const out: number[] = [];
  const walk = (pid: number) => db.tasks.filter((t) => t.parent_id === pid).forEach((t) => { out.push(t.id); walk(t.id); });
  walk(id);
  return out;
}

/* ---------------------------------------------------------------- auth */
on('POST', '/auth/login', ({ body }) => {
  if (body?.password !== db.password) throw new HttpError(401, 'Incorrect password', 'invalid_credentials');
  localStorage.setItem(ADMIN_KEY, '1');
  return { is_admin: true };
}, true);
on('POST', '/auth/logout', () => { localStorage.removeItem(ADMIN_KEY); }, true);
on('GET', '/auth/me', () => ({ is_admin: isAdmin() }));
on('POST', '/auth/change-password', ({ body }) => {
  if (body.old !== db.password) throw new HttpError(400, 'Current password is incorrect', 'invalid_credentials');
  if (!body.new || body.new.length < 4) throw bad('New password must be at least 4 characters');
  db.password = body.new;
});

/* ------------------------------------------------------------ projects */
on('GET', '/projects', () => db.projects.map(projectOut));
on('POST', '/projects', ({ body }) => {
  if (!body.name || !body.code || !body.start_date) throw bad('name, code and start_date are required');
  const p = stamp(db, { description: null, color: '#2DD4BF', target_end_date: null, status: 'planning', ...body }) as Project;
  db.projects.push(p);
  return projectOut(p);
});
on('GET', '/projects/{id}', ({ params }) => projectOut(find(db.projects, params[0], 'Project')));
on('PATCH', '/projects/{id}', ({ params, body }) => {
  const p = patch(find(db.projects, params[0], 'Project'), body);
  reschedule(p.id);
  return projectOut(p);
});
on('DELETE', '/projects/{id}', ({ params }) => {
  const id = Number(params[0]);
  remove(db.projects, id);
  const ids = new Set(db.tasks.filter((t) => t.project_id === id).map((t) => t.id));
  db.tasks = db.tasks.filter((t) => !ids.has(t.id));
  db.dependencies = db.dependencies.filter((d) => !ids.has(d.successor_id) && !ids.has(d.predecessor_id));
  db.progress = db.progress.filter((p) => !ids.has(p.task_id));
});
on('GET', '/projects/{id}/tasks', ({ params }) => {
  find(db.projects, params[0], 'Project');
  return taskRows(db, Number(params[0]));
});
on('GET', '/projects/{id}/gantt', ({ params }) => {
  const p = find(db.projects, params[0], 'Project');
  const tasks = taskRows(db, p.id);
  const ids = new Set(tasks.map((t) => t.id));
  const starts = tasks.map((t) => t.computed_start).filter(Boolean) as string[];
  const ends = tasks.map((t) => t.computed_end).filter(Boolean) as string[];
  const start = [p.start_date, ...starts].sort()[0];
  const end = [p.target_end_date ?? p.start_date, ...ends].sort().at(-1)!;
  const memberGroups = new Set(db.personGroups.map((g) => g.group_id));
  return {
    tasks,
    dependencies: db.dependencies.filter((d) => ids.has(d.successor_id)),
    range: { start, end },
    critical_ids: tasks.filter((t) => t.is_critical).map((t) => t.id),
    holidays: db.holidays.filter((h) => memberGroups.has(h.group_id) && h.date >= start && h.date <= end).map(({ date, name, group_id }) => ({ date, name, group_id })),
  };
});
on('POST', '/projects/{id}/reschedule', ({ params }) => reschedule(find(db.projects, params[0], 'Project').id));

/* --------------------------------------------------------------- tasks */
on('POST', '/tasks', ({ body }) => {
  find(db.projects, body.project_id, 'Project');
  if (!body.name) throw bad('name is required');
  const siblings = db.tasks.filter((t) => t.project_id === body.project_id && (t.parent_id ?? null) === (body.parent_id ?? null));
  const t = stamp(db, {
    parent_id: null, description: null, sort_order: siblings.length, assignee_id: null, allocation_pct: 100, duration_days: body.is_milestone ? 0 : 5,
    pinned_start: null, pinned_end: null, weight: null, is_milestone: false, sequential_children: false, status: 'not_started', priority: 'med',
    color: null, computed_start: null, computed_end: null, is_critical: false, slack_days: null, conflict: null, ...body,
  }) as Task;
  db.tasks.push(t);
  reschedule(t.project_id);
  return t;
});
on('PATCH', '/tasks/{id}', ({ params, body }) => {
  const t = patch(find(db.tasks, params[0], 'Task'), body);
  reschedule(t.project_id);
  return t;
});
on('DELETE', '/tasks/{id}', ({ params }) => {
  const t = find(db.tasks, params[0], 'Task');
  const ids = new Set([t.id, ...descendants(t.id)]);
  db.tasks = db.tasks.filter((x) => !ids.has(x.id));
  db.dependencies = db.dependencies.filter((d) => !ids.has(d.successor_id) && !ids.has(d.predecessor_id));
  db.progress = db.progress.filter((p) => !ids.has(p.task_id));
  reschedule(t.project_id);
});
on('POST', '/tasks/{id}/move', ({ params, body }) => {
  const t = find(db.tasks, params[0], 'Task');
  const parent = body.parent_id ?? null;
  if (parent != null && (parent === t.id || descendants(t.id).includes(parent))) throw new HttpError(409, 'Cannot move a task under itself', 'invalid_move');
  const sibs = db.tasks.filter((x) => x.project_id === t.project_id && (x.parent_id ?? null) === parent && x.id !== t.id).sort((a, b) => a.sort_order - b.sort_order);
  sibs.splice(Math.max(0, Math.min(sibs.length, body.sort_order)), 0, t);
  sibs.forEach((s, i) => { s.sort_order = i; });
  t.parent_id = parent;
  t.updated_at = nowStamp();
  reschedule(t.project_id);
  return t;
});
on('GET', '/tasks/{id}/progress-history', ({ params }) => db.progress.filter((p) => p.task_id === Number(params[0])).sort((a, b) => (a.week_start < b.week_start ? -1 : 1)));

on('POST', '/dependencies', ({ body }) => {
  const pred = find(db.tasks, body.predecessor_id, 'Predecessor');
  const succ = find(db.tasks, body.successor_id, 'Successor');
  if (pred.project_id !== succ.project_id) throw bad('Dependencies must be within the same project');
  if (pred.id === succ.id) throw new HttpError(409, 'A task cannot depend on itself', 'dependency_cycle');
  const cyc = wouldCycle(pred.id, succ.id);
  if (cyc) throw new HttpError(409, `Dependency cycle: ${cyc.join(' → ')}`, 'dependency_cycle');
  const d = stamp(db, { predecessor_id: pred.id, successor_id: succ.id, type: body.type ?? 'FS', lag_days: body.lag_days ?? 0 }) as Dependency;
  db.dependencies.push(d);
  try {
    reschedule(succ.project_id);
  } catch (e) {
    db.dependencies.pop();
    throw e;
  }
  return d;
});
on('DELETE', '/dependencies/{id}', ({ params }) => {
  const d = find(db.dependencies, params[0], 'Dependency');
  remove(db.dependencies, d.id);
  const t = db.tasks.find((x) => x.id === d.successor_id);
  if (t) reschedule(t.project_id);
});

/* -------------------------------------------------------------- people */
on('GET', '/people', () => db.people.map(personOut));
on('POST', '/people', ({ body }) => {
  if (!body.name || !body.employee_no) throw bad('name and employee_no are required');
  if (db.people.some((p) => p.employee_no === body.employee_no)) throw new HttpError(409, 'Employee number already exists', 'duplicate');
  const { group_ids = [], ...rest } = body;
  const p = stamp(db, { email: null, role_title: null, color: '#60A5FA', active: true, daily_hours: 8, ...rest, avatar_initials: initials(rest.name) });
  db.people.push(p);
  for (const g of group_ids) db.personGroups.push({ person_id: p.id, group_id: g });
  return personOut(p);
});
on('GET', '/people/{id}', ({ params }) => personOut(find(db.people, params[0], 'Person')));
on('PATCH', '/people/{id}', ({ params, body }) => {
  const p = find(db.people, params[0], 'Person');
  if (body.employee_no && db.people.some((x) => x.employee_no === body.employee_no && x.id !== p.id)) throw new HttpError(409, 'Employee number already exists', 'duplicate');
  const { group_ids, ...rest } = body;
  patch(p, rest);
  p.avatar_initials = initials(p.name);
  if (group_ids) {
    db.personGroups = db.personGroups.filter((g) => g.person_id !== p.id);
    for (const g of group_ids) db.personGroups.push({ person_id: p.id, group_id: g });
  }
  db.projects.forEach((pr) => reschedule(pr.id));
  return personOut(p);
});
on('DELETE', '/people/{id}', ({ params }) => {
  const id = Number(params[0]);
  remove(db.people, id);
  db.personGroups = db.personGroups.filter((g) => g.person_id !== id);
  db.tasks.forEach((t) => { if (t.assignee_id === id) t.assignee_id = null; });
  db.leaves = db.leaves.filter((l) => l.person_id !== id);
  db.loans = db.loans.filter((l) => l.person_id !== id);
});
on('GET', '/people/{id}/schedule', ({ params, q }) => {
  const p = find(db.people, params[0], 'Person');
  const { from, to } = rangeParams(q, 6);
  const ctx = makeCtx(db);
  return { person_id: p.id, from, to, days: eachDayISO(from, to).map((d) => personDay(p.id, d, ctx)) };
});
on('GET', '/people/{id}/summary', ({ params }) => {
  const p = find(db.people, params[0], 'Person');
  const today = todayISO();
  const items = db.projects.flatMap((proj) => {
    const all = db.tasks.filter((t) => t.project_id === proj.id);
    const byId = new Map(all.map((t) => [t.id, t]));
    return all
      .filter((t) => isLeaf(db, t.id) && effectiveAssignee(byId, t) === p.id)
      .map((t) => ({ task_id: t.id, project_id: proj.id, project_name: proj.name, name: t.name, start: t.computed_start, end: t.computed_end, percent: leafPercent(db, t.id), status: t.status }));
  });
  const year = Number(today.slice(0, 4));
  return {
    person: personOut(p),
    active_tasks: items.filter((t) => t.start! <= today && t.end! >= today && t.percent < 100),
    upcoming: items.filter((t) => t.start! > today).sort((a, b) => (a.start! < b.start! ? -1 : 1)).slice(0, 10),
    overdue: items.filter((t) => t.end! < today && t.percent < 100),
    leave_balance: balances(year).filter((b) => b.person_id === p.id),
    loans: db.loans.filter((l) => l.person_id === p.id),
  };
});
on('GET', '/workload', ({ q }) => {
  const { from, to } = rangeParams(q);
  const dates = eachDayISO(from, to);
  const ctx = makeCtx(db);
  return {
    from, to, dates,
    people: db.people.filter((p) => p.active).map((p) => ({
      person_id: p.id,
      name: p.name,
      days: dates.map((d) => {
        const day = personDay(p.id, d, ctx);
        return { capacity: day.capacity, load: round(day.load) };
      }),
    })),
  };
});

/* -------------------------------------------------- groups & holidays */
on('GET', '/groups', () => db.groups.map(groupOut));
on('POST', '/groups', ({ body }) => {
  if (!body.name) throw bad('name is required');
  const g = stamp(db, { color: '#60A5FA', description: null, weekly_off: [5, 6], ...body });
  db.groups.push(g);
  return groupOut(g);
});
on('PATCH', '/groups/{id}', ({ params, body }) => {
  const g = patch(find(db.groups, params[0], 'Group'), body);
  db.projects.forEach((p) => reschedule(p.id));
  return groupOut(g);
});
on('DELETE', '/groups/{id}', ({ params }) => {
  const id = Number(params[0]);
  remove(db.groups, id);
  db.personGroups = db.personGroups.filter((g) => g.group_id !== id);
  db.holidays = db.holidays.filter((h) => h.group_id !== id);
});
on('POST', '/groups/{id}/members', ({ params, body }) => {
  const g = find(db.groups, params[0], 'Group');
  db.personGroups = db.personGroups.filter((x) => x.group_id !== g.id);
  for (const pid of body.person_ids ?? []) db.personGroups.push({ person_id: pid, group_id: g.id });
  db.projects.forEach((p) => reschedule(p.id));
  return groupOut(g);
});
on('GET', '/holidays', ({ q }) => {
  const gid = q.get('group_id');
  const year = q.get('year');
  return db.holidays.filter((h) => (!gid || h.group_id === Number(gid)) && (!year || h.date.startsWith(year))).sort((a, b) => (a.date < b.date ? -1 : 1));
});
on('POST', '/holidays', ({ body }) => {
  find(db.groups, body.group_id, 'Group');
  if (db.holidays.some((h) => h.group_id === body.group_id && h.date === body.date)) throw new HttpError(409, 'Holiday already exists on that date', 'duplicate');
  const h = stamp(db, { date: body.date, name: body.name || 'Holiday', group_id: body.group_id });
  db.holidays.push(h);
  db.projects.forEach((p) => reschedule(p.id));
  return h;
});
on('DELETE', '/holidays/{id}', ({ params }) => {
  remove(db.holidays, Number(params[0]));
  db.projects.forEach((p) => reschedule(p.id));
});
on('POST', '/holidays/import', async ({ body, q }) => {
  const fd = body as FormData;
  const file = fd.get('file') as File | null;
  const gid = Number(fd.get('group_id') ?? q.get('group_id'));
  if (!file) throw bad('file is required');
  const text = await file.text();
  let imported = 0;
  let skipped = 0;
  const errors: string[] = [];
  const add = (date: string, name: string) => {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) { errors.push(`Bad date: ${date}`); return; }
    if (db.holidays.some((h) => h.group_id === gid && h.date === date)) { skipped++; return; }
    db.holidays.push(stamp(db, { date, name, group_id: gid }));
    imported++;
  };
  if (/BEGIN:VCALENDAR/.test(text)) {
    for (const ev of text.split('BEGIN:VEVENT').slice(1)) {
      const dt = /DTSTART[^:]*:(\d{4})(\d{2})(\d{2})/.exec(ev);
      const sum = /SUMMARY:(.*)/.exec(ev);
      if (dt) add(`${dt[1]}-${dt[2]}-${dt[3]}`, sum?.[1]?.trim() || 'Holiday');
    }
  } else {
    for (const line of text.split(/\r?\n/)) {
      const [date, ...name] = line.split(',');
      if (!date || /date/i.test(date)) continue;
      add(date.trim(), name.join(',').trim() || 'Holiday');
    }
  }
  db.projects.forEach((p) => reschedule(p.id));
  return { imported, skipped, errors };
});

/* --------------------------------------------------------------- leave */
on('GET', '/leave-types', () => db.leaveTypes);
on('POST', '/leave-types', ({ body }) => {
  if (!body.name) throw bad('name is required');
  const lt = stamp(db, { color: '#2DD4BF', annual_quota_days: 0, paid: true, ...body });
  db.leaveTypes.push(lt);
  return lt;
});
on('PATCH', '/leave-types/{id}', ({ params, body }) => patch(find(db.leaveTypes, params[0], 'Leave type'), body));
on('DELETE', '/leave-types/{id}', ({ params }) => {
  const id = Number(params[0]);
  if (db.leaves.some((l) => l.leave_type_id === id)) throw new HttpError(409, 'Leave type is in use', 'in_use');
  remove(db.leaveTypes, id);
});
on('GET', '/leave/balances', ({ q }) => balances(Number(q.get('year') ?? todayISO().slice(0, 4))));
on('GET', '/leave', ({ q }) => overlapsRange(db.leaves, q).map((l) => ({ ...l, days: leaveDays(l) })));
const validateLeave = (l: Partial<Leave>) => {
  if (l.start_date && l.end_date && l.end_date < l.start_date) throw bad('end_date must be on or after start_date');
  if (l.half_day && l.half_day !== 'none' && l.start_date !== l.end_date) throw bad('half_day is only valid for single-day leave');
};
on('POST', '/leave', ({ body }) => {
  validateLeave(body);
  const l = stamp(db, { half_day: 'none', note: null, ...body }) as Leave;
  db.leaves.push(l);
  db.projects.forEach((p) => reschedule(p.id));
  return { ...l, days: leaveDays(l) };
});
on('PATCH', '/leave/{id}', ({ params, body }) => {
  const l = find(db.leaves, params[0], 'Leave');
  validateLeave({ ...l, ...body });
  patch(l, body);
  db.projects.forEach((p) => reschedule(p.id));
  return { ...l, days: leaveDays(l) };
});
on('DELETE', '/leave/{id}', ({ params }) => {
  remove(db.leaves, Number(params[0]));
  db.projects.forEach((p) => reschedule(p.id));
});
on('PUT', '/leave-quotas', ({ body }) => {
  const row = db.leaveQuotas.find((x) => x.person_id === body.person_id && x.leave_type_id === body.leave_type_id && x.year === body.year);
  if (row) row.quota_days = body.quota_days;
  else db.leaveQuotas.push({ id: ++db.seq, ...body });
  return balances(body.year).find((b) => b.person_id === body.person_id && b.leave_type_id === body.leave_type_id);
});

/* --------------------------------------------------------------- loans */
on('GET', '/loans/summary', ({ q }) => {
  const { from, to } = rangeParams(q, 89);
  const per_project = new Map<string, { project_id: ID | null; label: string; days_lost: number }>();
  const per_person = new Map<number, number>();
  for (const l of db.loans) {
    if (l.end_date < from || l.start_date > to) continue;
    const s = l.start_date < from ? from : l.start_date;
    const e = l.end_date > to ? to : l.end_date;
    const lost = (countWorking(s, e) * l.allocation_pct) / 100;
    const label = l.destination_label ?? db.projects.find((p) => p.id === l.destination_project_id)?.name ?? '—';
    const key = `${l.destination_project_id ?? ''}|${label}`;
    const cur = per_project.get(key) ?? { project_id: l.destination_project_id, label, days_lost: 0 };
    cur.days_lost += lost;
    per_project.set(key, cur);
    per_person.set(l.person_id, (per_person.get(l.person_id) ?? 0) + lost);
  }
  return { from, to, per_project: [...per_project.values()], per_person: [...per_person.entries()].map(([person_id, days_lost]) => ({ person_id, days_lost })) };
});
on('GET', '/loans', ({ q }) => overlapsRange(db.loans, q));
const validateLoan = (l: any) => {
  if (l.end_date < l.start_date) throw bad('end_date must be on or after start_date');
  if (!(l.allocation_pct >= 1 && l.allocation_pct <= 100)) throw bad('allocation_pct must be 1–100');
  if (!l.destination_project_id && !l.destination_label) throw bad('Provide destination_project_id or destination_label');
};
on('POST', '/loans', ({ body }) => {
  validateLoan(body);
  const l = stamp(db, { destination_project_id: null, destination_label: null, reason: null, ...body });
  db.loans.push(l);
  db.projects.forEach((p) => reschedule(p.id));
  return l;
});
on('PATCH', '/loans/{id}', ({ params, body }) => {
  const l = find(db.loans, params[0], 'Loan');
  validateLoan({ ...l, ...body });
  patch(l, body);
  db.projects.forEach((p) => reschedule(p.id));
  return l;
});
on('DELETE', '/loans/{id}', ({ params }) => {
  remove(db.loans, Number(params[0]));
  db.projects.forEach((p) => reschedule(p.id));
});

/* ------------------------------------------------------------ progress */
on('GET', '/progress/week', ({ q }) => {
  const week = mondayOf(q.get('week_start') || todayISO());
  const weekEnd = addDaysISO(week, 6);
  const rows: WeekProgressRow[] = [];
  for (const proj of db.projects) {
    const all = db.tasks.filter((t) => t.project_id === proj.id);
    const byId = new Map(all.map((t) => [t.id, t]));
    for (const t of all) {
      if (!isLeaf(db, t.id) || !t.computed_start || !t.computed_end) continue;
      if (t.computed_start > weekEnd || t.computed_end < week) continue;
      const path: string[] = [];
      let cur = t.parent_id != null ? byId.get(t.parent_id) : undefined;
      while (cur) { path.unshift(cur.name); cur = cur.parent_id != null ? byId.get(cur.parent_id) : undefined; }
      const logs = db.progress.filter((p) => p.task_id === t.id).sort((a, b) => (a.week_start < b.week_start ? -1 : 1));
      const before = logs.filter((l) => l.week_start < week);
      rows.push({
        task_id: t.id, project_id: proj.id, project_name: proj.name, name: t.name, path,
        assignee_id: effectiveAssignee(byId, t), start: t.computed_start, end: t.computed_end,
        current_percent: leafPercent(db, t.id, weekEnd), planned_percent: round(plannedLeafPercent(t, addDaysISO(week, 4))),
        status: t.status, last_log: before.at(-1) ?? null, week_log: logs.find((l) => l.week_start === week) ?? null,
      });
    }
  }
  return { week_start: week, rows };
});
on('PUT', '/progress', ({ body }) => {
  const saved: ProgressLog[] = [];
  for (const e of body as ProgressEntry[]) {
    const t = find(db.tasks, e.task_id, 'Task');
    if (!isLeaf(db, t.id)) throw bad(`Task ${t.name} is a parent; progress is rolled up`);
    const week = mondayOf(e.week_start);
    const prev = db.progress.filter((p) => p.task_id === t.id && p.week_start < week).sort((a, b) => (a.week_start < b.week_start ? -1 : 1)).at(-1);
    const base = prev?.percent_complete ?? 0;
    const pct = Math.max(0, Math.min(100, e.delta != null ? base + e.delta : (e.percent_complete ?? base)));
    let row = db.progress.find((p) => p.task_id === t.id && p.week_start === week);
    if (row) Object.assign(row, { percent_complete: pct, delta_entered: e.delta ?? null, note: e.note ?? row.note, logged_at: nowStamp(), updated_at: nowStamp() });
    else {
      row = stamp(db, { task_id: t.id, week_start: week, percent_complete: pct, delta_entered: e.delta ?? null, note: e.note ?? null, logged_at: nowStamp() }) as ProgressLog;
      db.progress.push(row);
    }
    const latest = leafPercent(db, t.id);
    if (t.status !== 'blocked' || latest >= 100) t.status = latest >= 100 ? 'done' : latest > 0 ? 'in_progress' : 'not_started';
    saved.push(row);
  }
  return { saved };
});

/* ------------------------------------------------------------- reports */
on('GET', '/reports/portfolio', (): PortfolioReport => {
  const projects = db.projects.map((p) => {
    const o = projectOut(p);
    return { project: o, percent: o.percent!, planned_percent: o.planned_percent!, variance: round(o.percent! - o.planned_percent!), health: o.health!, computed_end: o.computed_end ?? null };
  });
  const today = todayISO();
  const from = mondayOf(today);
  const ctx = makeCtx(db);
  const overloaded = db.people.filter((p) => eachDayISO(from, addDaysISO(from, 13)).some((d) => {
    const day = personDay(p.id, d, ctx);
    return day.load > day.capacity + 0.01;
  })).length;
  return {
    projects,
    totals: {
      projects: projects.length,
      active: db.projects.filter((p) => p.status === 'active').length,
      on_track: projects.filter((p) => p.health === 'on_track').length,
      at_risk: projects.filter((p) => p.health === 'at_risk').length,
      late: projects.filter((p) => p.health === 'late').length,
      tasks: db.tasks.length,
      overdue_tasks: db.tasks.filter((t) => isLeaf(db, t.id) && t.computed_end && t.computed_end < today && leafPercent(db, t.id) < 100).length,
      people: db.people.length,
      overloaded_people: overloaded,
    },
  };
});
on('GET', '/reports/project/{id}', ({ params }) => projectReport(Number(params[0])));
on('GET', '/reports/project/{id}/export.xlsx', ({ params }) => {
  const r = projectReport(Number(params[0]));
  const csv = ['Task,Percent,Planned,Variance', ...r.phases.map((p) => `"${p.name}",${p.percent},${p.planned_percent},${round(p.percent - p.planned_percent)}`)].join('\n');
  return new Response(new Blob([csv], { type: 'text/csv' }), { status: 200 });
});

/* --------------------------------------------------------- search/etc */
on('GET', '/search', ({ q }) => {
  const s = (q.get('q') ?? '').trim().toLowerCase();
  if (!s) return { projects: [], tasks: [], people: [] };
  const m = (x: string | null | undefined) => !!x && x.toLowerCase().includes(s);
  return {
    projects: db.projects.filter((p) => m(p.name) || m(p.code)).slice(0, 8).map(({ id, name, code, color }) => ({ id, name, code, color })),
    tasks: db.tasks.filter((t) => m(t.name)).slice(0, 12).map((t) => ({ id: t.id, name: t.name, project_id: t.project_id, project_code: db.projects.find((p) => p.id === t.project_id)?.code ?? '' })),
    people: db.people.filter((p) => m(p.name) || m(p.employee_no) || m(p.email)).slice(0, 8).map((p) => ({ id: p.id, name: p.name, employee_no: p.employee_no, color: p.color, avatar_initials: initials(p.name) })),
  };
});
on('GET', '/settings', () => db.settings);
on('PUT', '/settings', ({ body }) => {
  db.settings = { ...db.settings, ...body };
  return db.settings;
});
on('GET', '/settings/backup', () => new Response(new Blob([JSON.stringify(db, null, 2)], { type: 'application/octet-stream' }), { status: 200 }));
on('POST', '/settings/restore', async ({ body }) => {
  const file = (body as FormData).get('file') as File | null;
  if (!file) throw bad('file is required');
  try {
    db = JSON.parse(await file.text());
  } catch {
    throw bad('Mock mode can only restore a backup downloaded from mock mode');
  }
  return { ok: true };
});
on('POST', '/settings/reset-demo', () => {
  const pw = db.password;
  db = buildSeed();
  db.password = pw;
  return { ok: true };
});

/* ------------------------------------------------------------- entry */
const latency = () => new Promise((r) => setTimeout(r, 120 + Math.random() * 180));

export async function handleMockRequest(method: Method, path: string, q: URLSearchParams, body: unknown): Promise<Response> {
  await latency();
  for (const r of routes) {
    if (r.method !== method) continue;
    const m = r.re.exec(path);
    if (!m) continue;
    if (method !== 'GET' && !r.open && !isAdmin()) return json(401, { detail: 'Admin login required', code: 'unauthorized' });
    try {
      const snapshot = method === 'GET' ? null : JSON.stringify(db);
      try {
        const out = await r.fn({ params: m.slice(1), q, body });
        if (out instanceof Response) return out;
        if (method !== 'GET') persist();
        return json(out === undefined ? 204 : 200, out);
      } catch (e) {
        if (snapshot) db = JSON.parse(snapshot);
        throw e;
      }
    } catch (e) {
      if (e instanceof HttpError) return json(e.status, { detail: e.detail, code: e.code });
      console.error('[mock]', e);
      return json(500, { detail: String((e as Error).message ?? e), code: 'server_error' });
    }
  }
  return json(404, { detail: `No mock route for ${method} ${path}`, code: 'not_found' });
}

/** Test/dev helper. */
export function resetMockDb() {
  db = buildSeed();
  persist();
}
