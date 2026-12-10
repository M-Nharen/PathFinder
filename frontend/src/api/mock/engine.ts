/**
 * Simplified in-browser port of the backend services (SPEC §4) so the mock
 * layer returns believable computed fields. Not authoritative — the Python
 * backend is the source of truth.
 */
import { addDaysISO, eachDayISO, fromISO, mondayOf, todayISO, weekdayMon0 } from '@/lib/dates';
import type { Health, ID, ISODate, Task, TaskRow } from '../types';
import type { MockDB } from './db';

const DEFAULT_OFF = [5, 6];

/* ------------------------------------------------------------ calendar */
export interface CalendarCtx {
  db: MockDB;
  holidaysByGroup: Map<ID, Set<string>>;
  groupsOf: Map<ID, ID[]>;
}

export function makeCtx(db: MockDB): CalendarCtx {
  const holidaysByGroup = new Map<ID, Set<string>>();
  for (const h of db.holidays) {
    if (!holidaysByGroup.has(h.group_id)) holidaysByGroup.set(h.group_id, new Set());
    holidaysByGroup.get(h.group_id)!.add(h.date);
  }
  const groupsOf = new Map<ID, ID[]>();
  for (const pg of db.personGroups) {
    if (!groupsOf.has(pg.person_id)) groupsOf.set(pg.person_id, []);
    groupsOf.get(pg.person_id)!.push(pg.group_id);
  }
  return { db, holidaysByGroup, groupsOf };
}

export function weeklyOffFor(ctx: CalendarCtx, personId: ID | null): number[] {
  if (personId == null) return DEFAULT_OFF;
  const gids = ctx.groupsOf.get(personId) ?? [];
  if (!gids.length) return DEFAULT_OFF;
  const s = new Set<number>();
  for (const gid of gids) ctx.db.groups.find((g) => g.id === gid)?.weekly_off.forEach((d) => s.add(d));
  return [...s];
}

export function holidayFor(ctx: CalendarCtx, personId: ID | null, d: ISODate): { name: string; group_id: ID } | null {
  if (personId == null) return null;
  for (const gid of ctx.groupsOf.get(personId) ?? []) {
    if (ctx.holidaysByGroup.get(gid)?.has(d)) {
      const h = ctx.db.holidays.find((x) => x.group_id === gid && x.date === d)!;
      return { name: h.name, group_id: gid };
    }
  }
  return null;
}

export function leaveOn(ctx: CalendarCtx, personId: ID, d: ISODate) {
  return ctx.db.leaves.find((l) => l.person_id === personId && l.start_date <= d && l.end_date >= d) ?? null;
}

export function loansOn(ctx: CalendarCtx, personId: ID, d: ISODate) {
  return ctx.db.loans.filter((l) => l.person_id === personId && l.start_date <= d && l.end_date >= d);
}

/** capacity(p, d) per SPEC §4. */
export function capacity(ctx: CalendarCtx, personId: ID | null, d: ISODate): number {
  if (weeklyOffFor(ctx, personId).includes(weekdayMon0(d))) return 0;
  if (personId == null) return 1;
  if (holidayFor(ctx, personId, d)) return 0;
  let c = 1;
  const lv = leaveOn(ctx, personId, d);
  if (lv) c = lv.half_day !== 'none' && lv.start_date === lv.end_date ? 0.5 : 0;
  const loanPct = loansOn(ctx, personId, d).reduce((s, l) => s + l.allocation_pct, 0);
  return Math.max(0, c * (1 - loanPct / 100));
}

export function isWorkingDay(ctx: CalendarCtx, personId: ID | null, d: ISODate): boolean {
  return capacity(ctx, personId, d) > 0;
}

function nextWorking(ctx: CalendarCtx, pid: ID | null, d: ISODate, inclusive: boolean): ISODate {
  let cur = inclusive ? d : addDaysISO(d, 1);
  for (let i = 0; i < 3650 && !isWorkingDay(ctx, pid, cur); i++) cur = addDaysISO(cur, 1);
  return cur;
}

function shiftWorking(ctx: CalendarCtx, pid: ID | null, d: ISODate, n: number): ISODate {
  let cur = d;
  const step = n >= 0 ? 1 : -1;
  let left = Math.abs(n);
  for (let i = 0; left > 0 && i < 3650; i++) {
    cur = addDaysISO(cur, step);
    if (isWorkingDay(ctx, pid, cur)) left--;
  }
  return cur;
}

export function countWorking(from: ISODate, to: ISODate, off: number[] = DEFAULT_OFF): number {
  if (to < from) return 0;
  return eachDayISO(from, to).filter((d) => !off.includes(weekdayMon0(d))).length;
}

/* ----------------------------------------------------------- scheduler */
export function effectiveAssignee(tasks: Map<ID, Task>, t: Task): ID | null {
  let cur: Task | undefined = t;
  while (cur) {
    if (cur.assignee_id != null) return cur.assignee_id;
    cur = cur.parent_id != null ? tasks.get(cur.parent_id) : undefined;
  }
  return null;
}

export class CycleError extends Error {
  constructor(public path: string[]) {
    super(`Dependency cycle: ${path.join(' → ')}`);
  }
}

export function scheduleProject(db: MockDB, projectId: ID): { updated: number; conflicts: { task_id: ID; conflict: string }[] } {
  const ctx = makeCtx(db);
  const found = db.projects.find((p) => p.id === projectId);
  if (!found) return { updated: 0, conflicts: [] };
  const project = found;
  const all = db.tasks.filter((t) => t.project_id === projectId);
  const byId = new Map(all.map((t) => [t.id, t]));
  const children = new Map<ID | null, Task[]>();
  for (const t of all) {
    const k = t.parent_id ?? null;
    if (!children.has(k)) children.set(k, []);
    children.get(k)!.push(t);
  }
  for (const list of children.values()) list.sort((a, b) => a.sort_order - b.sort_order);
  const deps = db.dependencies.filter((d) => byId.has(d.successor_id));

  /** predecessors of a task incl. virtual sequential edges */
  const predsOf = (t: Task) => {
    const res: { id: ID; type: 'FS' | 'SS'; lag: number }[] = deps
      .filter((d) => d.successor_id === t.id)
      .map((d) => ({ id: d.predecessor_id, type: d.type, lag: d.lag_days }));
    if (t.parent_id != null) {
      const parent = byId.get(t.parent_id);
      if (parent?.sequential_children) {
        const sibs = children.get(parent.id)!;
        const i = sibs.indexOf(t);
        if (i > 0) res.push({ id: sibs[i - 1].id, type: 'FS', lag: 0 });
      }
    }
    return res;
  };

  const result = new Map<ID, { start: ISODate; end: ISODate }>();
  const visiting: ID[] = [];
  const conflicts: { task_id: ID; conflict: string }[] = [];

  const earliestFrom = (t: Task, pid: ID | null): { es: ISODate } => {
    let es = nextWorking(ctx, pid, project.start_date, true);
    // own preds + all ancestors' preds
    let cur: Task | undefined = t;
    while (cur) {
      for (const p of predsOf(cur)) {
        // a child never depends on its own ancestor's schedule
        const pr = sched(p.id);
        let cand: ISODate;
        if (p.type === 'FS') cand = nextWorking(ctx, pid, shiftWorking(ctx, pid, pr.end, p.lag), false);
        else cand = nextWorking(ctx, pid, shiftWorking(ctx, pid, pr.start, p.lag), true);
        if (cand > es) es = cand;
      }
      cur = cur.parent_id != null ? byId.get(cur.parent_id) : undefined;
    }
    return { es };
  };

  function sched(id: ID): { start: ISODate; end: ISODate } {
    const done = result.get(id);
    if (done) return done;
    const t = byId.get(id);
    if (!t) return { start: project.start_date, end: project.start_date };
    if (visiting.includes(id)) {
      const path = [...visiting.slice(visiting.indexOf(id)), id].map((x) => byId.get(x)?.name ?? String(x));
      throw new CycleError(path);
    }
    visiting.push(id);
    const kids = children.get(id) ?? [];
    let r: { start: ISODate; end: ISODate };
    t.conflict = null;
    if (kids.length) {
      const spans = kids.map((k) => sched(k.id));
      r = {
        start: spans.reduce((m, s) => (s.start < m ? s.start : m), spans[0].start),
        end: spans.reduce((m, s) => (s.end > m ? s.end : m), spans[0].end),
      };
    } else {
      const pid = effectiveAssignee(byId, t);
      const { es } = earliestFrom(t, pid);
      let start = es;
      if (t.pinned_start) {
        start = t.pinned_start;
        if (t.pinned_start < es) t.conflict = `Pinned start ${t.pinned_start} is before dependency-derived earliest start ${es}`;
      }
      let end: ISODate;
      if (t.is_milestone) end = start;
      else if (t.pinned_end) {
        end = t.pinned_end;
        if (end < start) t.conflict = `Pinned end ${end} is before start ${start}`;
      } else {
        let effort = Math.max(0, t.duration_days ?? 1);
        let d = start;
        end = start;
        const share = (t.allocation_pct || 100) / 100;
        for (let i = 0; effort > 1e-6 && i < 3650; i++) {
          const c = capacity(ctx, pid, d) * share;
          if (c > 0) {
            effort -= c;
            end = d;
          }
          d = addDaysISO(d, 1);
        }
      }
      r = { start, end };
      if (t.conflict) conflicts.push({ task_id: t.id, conflict: t.conflict });
    }
    visiting.pop();
    result.set(id, r);
    return r;
  }

  for (const t of all) sched(t.id);

  // backward pass (approximate, default calendar) for slack / critical path
  const projEnd = [...result.values()].reduce((m, s) => (s.end > m ? s.end : m), project.start_date);
  const succs = new Map<ID, { id: ID; type: 'FS' | 'SS'; lag: number }[]>();
  for (const t of all) for (const p of predsOf(t)) {
    if (!succs.has(p.id)) succs.set(p.id, []);
    succs.get(p.id)!.push({ id: t.id, type: p.type, lag: p.lag });
  }
  const lateEnd = new Map<ID, ISODate>();
  const late = (id: ID, depth = 0): ISODate => {
    if (lateEnd.has(id)) return lateEnd.get(id)!;
    if (depth > 500) return projEnd;
    let le = projEnd;
    const t = byId.get(id)!;
    // inherit parent's successors
    let cur: Task | undefined = t;
    while (cur) {
      for (const s of succs.get(cur.id) ?? []) {
        const sr = result.get(s.id)!;
        const sLateEnd = late(s.id, depth + 1);
        const dur = countWorking(sr.start, sr.end);
        const sLateStart = shiftWorking(ctx, null, sLateEnd, -Math.max(0, dur - 1));
        const cand = s.type === 'FS' ? shiftWorking(ctx, null, sLateStart, -1 - s.lag) : addDaysISO(sLateStart, dur);
        if (cand < le) le = cand;
      }
      cur = cur.parent_id != null ? byId.get(cur.parent_id) : undefined;
    }
    lateEnd.set(id, le);
    return le;
  };

  let updated = 0;
  for (const t of all) {
    const r = result.get(t.id)!;
    const kids = children.get(t.id) ?? [];
    let slack: number;
    if (kids.length) {
      const leafSlacks = kids.map((k) => k.slack_days ?? 0);
      slack = Math.min(...leafSlacks, 999);
    } else {
      const le = late(t.id);
      slack = le >= r.end ? countWorking(addDaysISO(r.end, 1), le) : -countWorking(addDaysISO(le, 1), r.end);
    }
    if (t.computed_start !== r.start || t.computed_end !== r.end) updated++;
    t.computed_start = r.start;
    t.computed_end = r.end;
    t.slack_days = slack;
    t.is_critical = slack <= 0;
  }
  // parents after leaves (so their kids' slack is fresh)
  const depthOf = (t: Task): number => (t.parent_id == null ? 0 : 1 + depthOf(byId.get(t.parent_id)!));
  for (const t of [...all].sort((a, b) => depthOf(b) - depthOf(a))) {
    const kids = children.get(t.id) ?? [];
    if (kids.length) {
      t.slack_days = Math.min(...kids.map((k) => k.slack_days ?? 0));
      t.is_critical = kids.some((k) => k.is_critical);
    }
  }
  return { updated, conflicts };
}

/* ---------------------------------------------------------- progress */
export function leafPercent(db: MockDB, taskId: ID, asOf?: ISODate): number {
  const logs = db.progress
    .filter((p) => p.task_id === taskId && (!asOf || p.week_start <= asOf))
    .sort((a, b) => (a.week_start < b.week_start ? -1 : 1));
  return logs.length ? logs[logs.length - 1].percent_complete : 0;
}

export function plannedLeafPercent(t: Task, at: ISODate): number {
  if (!t.computed_start || !t.computed_end) return 0;
  if (at < t.computed_start) return 0;
  if (at >= t.computed_end) return 100;
  const total = Math.max(1, countWorking(t.computed_start, t.computed_end));
  return Math.min(100, (100 * countWorking(t.computed_start, at)) / total);
}

const weightOf = (t: Task) => (t.is_milestone ? 0 : (t.weight ?? t.duration_days ?? 1));

export function rollup(db: MockDB, projectId: ID, at: ISODate = todayISO(), asOfLogs?: ISODate) {
  const all = db.tasks.filter((t) => t.project_id === projectId);
  const kids = new Map<ID | null, Task[]>();
  for (const t of all) {
    const k = t.parent_id ?? null;
    if (!kids.has(k)) kids.set(k, []);
    kids.get(k)!.push(t);
  }
  const actual = new Map<ID, number>();
  const planned = new Map<ID, number>();
  const weight = new Map<ID, number>();
  const walk = (t: Task): void => {
    const ch = kids.get(t.id) ?? [];
    if (!ch.length) {
      actual.set(t.id, leafPercent(db, t.id, asOfLogs));
      planned.set(t.id, plannedLeafPercent(t, at));
      weight.set(t.id, weightOf(t));
      return;
    }
    ch.forEach(walk);
    const w = ch.reduce((s, c) => s + weight.get(c.id)!, 0);
    actual.set(t.id, w ? ch.reduce((s, c) => s + actual.get(c.id)! * weight.get(c.id)!, 0) / w : 0);
    planned.set(t.id, w ? ch.reduce((s, c) => s + planned.get(c.id)! * weight.get(c.id)!, 0) / w : 0);
    weight.set(t.id, t.weight ?? w);
  };
  const roots = kids.get(null) ?? [];
  roots.forEach(walk);
  const tw = roots.reduce((s, r) => s + weight.get(r.id)!, 0);
  const projectActual = tw ? roots.reduce((s, r) => s + actual.get(r.id)! * weight.get(r.id)!, 0) / tw : 0;
  const projectPlanned = tw ? roots.reduce((s, r) => s + planned.get(r.id)! * weight.get(r.id)!, 0) / tw : 0;
  return { actual, planned, projectActual, projectPlanned, kids };
}

export function health(variance: number, pastEnd: boolean, percent: number): Health {
  if (variance < -15 || (pastEnd && percent < 100)) return 'late';
  if (variance < -5) return 'at_risk';
  return 'on_track';
}

export function taskRows(db: MockDB, projectId: ID): TaskRow[] {
  const all = db.tasks.filter((t) => t.project_id === projectId);
  const byId = new Map(all.map((t) => [t.id, t]));
  const { actual, planned, kids } = rollup(db, projectId);
  const out: TaskRow[] = [];
  const walk = (list: Task[], depth: number) => {
    for (const t of [...list].sort((a, b) => a.sort_order - b.sort_order)) {
      const ch = kids.get(t.id) ?? [];
      out.push({
        ...t,
        depth,
        has_children: ch.length > 0,
        effective_assignee_id: effectiveAssignee(byId, t),
        percent: Math.round((actual.get(t.id) ?? 0) * 10) / 10,
        planned_percent: Math.round((planned.get(t.id) ?? 0) * 10) / 10,
      });
      walk(ch, depth + 1);
    }
  };
  walk(kids.get(null) ?? [], 0);
  return out;
}

export function isLeaf(db: MockDB, id: ID) {
  return !db.tasks.some((t) => t.parent_id === id);
}

export { mondayOf, fromISO };
