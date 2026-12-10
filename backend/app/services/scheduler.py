"""Auto-scheduling engine — SPEC §4.

The core (:func:`schedule`) works on plain dataclasses so it can be unit-tested
without a database; :func:`reschedule_project` loads a project, runs the engine
and writes the cached ``computed_*`` fields back.

Semantics (see also DECISIONS.md):
* A task's *effective constraints* are its own incoming dependencies, the
  virtual FS(0) edge from the previous sibling when the parent has
  ``sequential_children``, plus all effective constraints of its parent
  (children inherit their parent's predecessors). Only leaves are scheduled
  directly; parents span their children.
* FS: start = next working day (successor's calendar) after ``pred.end`` moved
  by ``lag`` working days.  SS: start = ``pred.start`` moved by ``lag``
  working days (rolled forward to a working day).
* End consumes ``duration_days`` of effort at
  ``capacity(assignee, d) * allocation_pct/100`` per day.
* Critical path: backward pass; ``slack_days`` counted in working days.
"""
from __future__ import annotations

from collections import defaultdict, deque
from dataclasses import dataclass, field
from datetime import date, timedelta
from typing import Optional

from sqlalchemy import select
from sqlalchemy.orm import Session

from .. import models as m
from .calendar import MAX_SEARCH_DAYS, Calendar, NoCapacityError

EPS = 1e-6


@dataclass
class STask:
    id: int
    parent_id: Optional[int] = None
    sort_order: int = 0
    assignee_id: Optional[int] = None
    allocation_pct: float = 100.0
    duration_days: Optional[float] = None
    pinned_start: Optional[date] = None
    pinned_end: Optional[date] = None
    is_milestone: bool = False
    sequential_children: bool = False
    name: str = ""


@dataclass
class SDep:
    predecessor_id: int
    successor_id: int
    type: str = "FS"
    lag_days: int = 0


@dataclass
class SResult:
    start: Optional[date] = None
    end: Optional[date] = None
    slack_days: Optional[int] = None
    is_critical: bool = False
    conflict: Optional[str] = None
    effective_assignee_id: Optional[int] = None


class CycleError(Exception):
    def __init__(self, path: list[int]):
        self.path = path
        super().__init__("Dependency cycle: " + " -> ".join(str(p) for p in path))


@dataclass
class Graph:
    tasks: dict[int, STask]
    children: dict[Optional[int], list[int]]
    effective_assignee: dict[int, Optional[int]]
    constraints: dict[int, list[tuple[int, str, int]]]  # leaf -> [(pred, type, lag)]
    edges: dict[int, list[int]] = field(default_factory=dict)  # for topo sort


def _build_graph(tasks: list[STask], deps: list[SDep]) -> Graph:
    by_id = {t.id: t for t in tasks}
    children: dict[Optional[int], list[int]] = defaultdict(list)
    for t in tasks:
        pid = t.parent_id if t.parent_id in by_id else None
        children[pid].append(t.id)
    for k in children:
        children[k].sort(key=lambda i: (by_id[i].sort_order, i))

    # effective assignee (nearest ancestor with assignee)
    eff_assignee: dict[int, Optional[int]] = {}

    def resolve_assignee(tid: int, seen: frozenset = frozenset()) -> Optional[int]:
        if tid in eff_assignee:
            return eff_assignee[tid]
        t = by_id[tid]
        if t.assignee_id is not None:
            val = t.assignee_id
        elif t.parent_id in by_id and t.parent_id not in seen:
            val = resolve_assignee(t.parent_id, seen | {tid})
        else:
            val = None
        eff_assignee[tid] = val
        return val

    for t in tasks:
        resolve_assignee(t.id)

    own: dict[int, list[tuple[int, str, int]]] = defaultdict(list)
    for d in deps:
        if d.predecessor_id in by_id and d.successor_id in by_id:
            own[d.successor_id].append((d.predecessor_id, (d.type or "FS").upper(), int(d.lag_days or 0)))
    for pid, kids in children.items():
        if pid is not None and by_id[pid].sequential_children:
            for prev, nxt in zip(kids, kids[1:]):
                own[nxt].append((prev, "FS", 0))

    eff: dict[int, list[tuple[int, str, int]]] = {}

    def resolve_constraints(tid: int, depth: int = 0) -> list[tuple[int, str, int]]:
        if tid in eff:
            return eff[tid]
        t = by_id[tid]
        res = list(own.get(tid, []))
        if t.parent_id in by_id and depth < 10_000:
            res += resolve_constraints(t.parent_id, depth + 1)
        eff[tid] = res
        return res

    leaf_constraints: dict[int, list[tuple[int, str, int]]] = {}
    edges: dict[int, list[int]] = defaultdict(list)
    for t in tasks:
        if children.get(t.id):
            # parent: its dates come from its children
            for c in children[t.id]:
                edges[c].append(t.id)
        else:
            cons = resolve_constraints(t.id)
            leaf_constraints[t.id] = cons
            for pred, _, _ in cons:
                edges[pred].append(t.id)
    return Graph(by_id, dict(children), eff_assignee, leaf_constraints, dict(edges))


def _find_cycle(nodes: set[int], edges: dict[int, list[int]]) -> list[int]:
    """Return a cycle path (first == last) among ``nodes``."""
    color: dict[int, int] = {}
    stack: list[int] = []

    def dfs(u: int) -> Optional[list[int]]:
        color[u] = 1
        stack.append(u)
        for v in edges.get(u, []):
            if v not in nodes:
                continue
            if color.get(v) == 1:
                idx = stack.index(v)
                return stack[idx:] + [v]
            if color.get(v, 0) == 0:
                found = dfs(v)
                if found:
                    return found
        stack.pop()
        color[u] = 2
        return None

    for n in sorted(nodes):
        if color.get(n, 0) == 0:
            found = dfs(n)
            if found:
                return found
    return sorted(nodes)[:1] * 2


def _topo_order(g: Graph) -> list[int]:
    indeg: dict[int, int] = {tid: 0 for tid in g.tasks}
    for u, vs in g.edges.items():
        for v in vs:
            indeg[v] += 1
    q = deque(sorted(tid for tid, k in indeg.items() if k == 0))
    order: list[int] = []
    while q:
        u = q.popleft()
        order.append(u)
        for v in g.edges.get(u, []):
            indeg[v] -= 1
            if indeg[v] == 0:
                q.append(v)
    if len(order) != len(g.tasks):
        remaining = set(g.tasks) - set(order)
        raise CycleError(_find_cycle(remaining, g.edges))
    return order


def check_cycles(tasks: list[STask], deps: list[SDep]) -> None:
    """Raise :class:`CycleError` if the dependency/hierarchy graph has a cycle."""
    _topo_order(_build_graph(tasks, deps))


def schedule(
    tasks: list[STask],
    deps: list[SDep],
    project_start: date,
    cal: Calendar,
) -> dict[int, SResult]:
    g = _build_graph(tasks, deps)
    order = _topo_order(g)
    res: dict[int, SResult] = {tid: SResult(effective_assignee_id=g.effective_assignee.get(tid)) for tid in g.tasks}

    # ---------------------------------------------------------- forward pass
    for tid in order:
        t = g.tasks[tid]
        r = res[tid]
        kids = g.children.get(tid)
        if kids:
            starts = [res[c].start for c in kids if res[c].start]
            ends = [res[c].end for c in kids if res[c].end]
            r.start = min(starts) if starts else None
            r.end = max(ends) if ends else None
            continue
        _schedule_leaf(t, r, g, res, project_start, cal)

    # --------------------------------------------------------- backward pass
    all_ends = [r.end for r in res.values() if r.end]
    if not all_ends:
        return res
    project_end = max(all_ends)
    succ_of: dict[int, list[tuple[int, str, int]]] = defaultdict(list)
    for leaf, cons in g.constraints.items():
        for pred, typ, lag in cons:
            succ_of[pred].append((leaf, typ, lag))

    late_start: dict[int, date] = {}
    late_finish: dict[int, date] = {}
    for tid in reversed(order):
        t = g.tasks[tid]
        r = res[tid]
        if r.start is None or r.end is None:
            continue
        p = r.effective_assignee_id
        contribs: list[int] = []
        try:
            for s, typ, lag in succ_of.get(tid, []):
                if s not in late_start:
                    continue
                ls = late_start[s]
                if typ == "SS":
                    allowed_start = cal.add_working_days(p, ls, -lag)
                    contribs.append(cal.working_days_between(p, r.start, allowed_start))
                else:
                    base = cal.add_working_days(p, ls, -lag) - timedelta(days=1)
                    allowed_end = cal.prev_working_day_on_or_before(p, base)
                    contribs.append(cal.working_days_between(p, r.end, allowed_end))
            if t.parent_id in late_finish:
                contribs.append(cal.working_days_between(p, r.end, late_finish[t.parent_id]))
            else:
                # every task must also finish by the project end
                contribs.append(cal.working_days_between(p, r.end, project_end))
            slack = min(contribs)
            late_finish[tid] = cal.add_working_days(p, r.end, slack)
            late_start[tid] = cal.add_working_days(p, r.start, slack)
            r.slack_days = slack
        except NoCapacityError:
            r.slack_days = None

    # parents: slack = min over children (bottom-up)
    for tid in order:
        kids = g.children.get(tid)
        if kids:
            vals = [res[c].slack_days for c in kids if res[c].slack_days is not None]
            res[tid].slack_days = min(vals) if vals else None
    for r in res.values():
        r.is_critical = r.slack_days is not None and r.slack_days <= 0
    return res


def _schedule_leaf(t: STask, r: SResult, g: Graph, res: dict[int, SResult], project_start: date, cal: Calendar) -> None:
    p = r.effective_assignee_id
    conflicts: list[str] = []
    try:
        earliest = cal.next_working_day_on_or_after(p, project_start)
        for pred, typ, lag in g.constraints.get(t.id, []):
            pr = res.get(pred)
            if pr is None or pr.start is None or pr.end is None:
                continue
            if typ == "SS":
                cand = cal.next_working_day_on_or_after(p, cal.add_working_days(p, pr.start, lag))
            else:
                cand = cal.next_working_day_after(p, cal.add_working_days(p, pr.end, lag))
            if cand > earliest:
                earliest = cand
    except NoCapacityError:
        r.start = r.end = t.pinned_start or project_start
        r.conflict = "Assignee has no working capacity"
        return

    if t.pinned_start is not None:
        start = t.pinned_start
        if start < earliest:
            conflicts.append(
                f"Pinned start {start.isoformat()} is before earliest possible start {earliest.isoformat()}"
            )
    else:
        start = earliest
    r.start = start

    if t.is_milestone:
        r.end = start
    elif t.pinned_end is not None:
        r.end = t.pinned_end
        if t.pinned_end < start:
            conflicts.append(f"Pinned end {t.pinned_end.isoformat()} is before start {start.isoformat()}")
        elif t.duration_days:
            avail = cal.effort_in(p, start, t.pinned_end, t.allocation_pct or 0)
            if avail + EPS < (t.duration_days or 0):
                conflicts.append(
                    f"Pinned end {t.pinned_end.isoformat()} allows only {avail:g} of {t.duration_days:g} days of effort"
                )
    else:
        duration = t.duration_days
        if duration is None:
            duration = 1.0
            conflicts.append("No duration set; assumed 1 day")
        if duration <= 0:
            r.end = start
        elif (t.allocation_pct or 0) <= 0:
            r.end = start
            conflicts.append("Allocation is 0%; task can never finish")
        else:
            f = t.allocation_pct / 100.0
            effort = 0.0
            d = start
            end = None
            for _ in range(MAX_SEARCH_DAYS):
                effort += cal.capacity(p, d) * f
                if effort + EPS >= duration:
                    end = d
                    break
                d += timedelta(days=1)
            if end is None:
                end = d
                conflicts.append("Not enough capacity to finish within the scheduling horizon")
            r.end = end
    r.conflict = "; ".join(conflicts) if conflicts else None


# ---------------------------------------------------------------- DB layer
def _load_project_graph(db: Session, project_id: int) -> tuple[list[m.Task], list[STask], list[SDep]]:
    rows = list(db.scalars(select(m.Task).where(m.Task.project_id == project_id)))
    ids = {t.id for t in rows}
    stasks = [
        STask(
            id=t.id,
            parent_id=t.parent_id,
            sort_order=t.sort_order or 0,
            assignee_id=t.assignee_id,
            allocation_pct=t.allocation_pct if t.allocation_pct is not None else 100.0,
            duration_days=t.duration_days,
            pinned_start=t.pinned_start,
            pinned_end=t.pinned_end,
            is_milestone=bool(t.is_milestone),
            sequential_children=bool(t.sequential_children),
            name=t.name,
        )
        for t in rows
    ]
    sdeps = [
        SDep(d.predecessor_id, d.successor_id, d.type, d.lag_days)
        for d in db.scalars(select(m.Dependency).where(m.Dependency.successor_id.in_(ids)))
        if d.predecessor_id in ids
    ] if ids else []
    return rows, stasks, sdeps


def project_cycle_check(db: Session, project_id: int, extra: Optional[SDep] = None) -> None:
    _, stasks, sdeps = _load_project_graph(db, project_id)
    if extra is not None:
        sdeps.append(extra)
    check_cycles(stasks, sdeps)


def reschedule_project(db: Session, project_id: int, cal: Optional[Calendar] = None) -> dict[int, SResult]:
    project = db.get(m.Project, project_id)
    if project is None:
        return {}
    db.flush()
    rows, stasks, sdeps = _load_project_graph(db, project_id)
    if not rows:
        return {}
    cal = cal or Calendar.load(db)
    results = schedule(stasks, sdeps, project.start_date, cal)
    for t in rows:
        r = results[t.id]
        t.computed_start = r.start
        t.computed_end = r.end
        t.slack_days = r.slack_days
        t.is_critical = r.is_critical
        t.conflict = r.conflict
    db.flush()
    return results


def reschedule_all(db: Session) -> None:
    cal = Calendar.load(db)
    for pid in db.scalars(select(m.Project.id)):
        try:
            reschedule_project(db, pid, cal)
        except CycleError:
            pass
