"""Parent date / percent rollups, planned %, health — SPEC §4 "Progress"."""
from __future__ import annotations

from collections import defaultdict
from dataclasses import dataclass, field
from datetime import date
from typing import Iterable, Optional

from sqlalchemy import select
from sqlalchemy.orm import Session

from .. import models as m
from .calendar import Calendar

HEALTH_ON_TRACK = "on_track"
HEALTH_AT_RISK = "at_risk"
HEALTH_LATE = "late"


def clamp_pct(v: float) -> float:
    return max(0.0, min(100.0, float(v)))


class ProjectTree:
    """Ordered task hierarchy of one project with weight/rollup helpers."""

    def __init__(self, tasks: Iterable[m.Task]):
        self.by_id: dict[int, m.Task] = {t.id: t for t in tasks}
        self.children: dict[Optional[int], list[int]] = defaultdict(list)
        for t in self.by_id.values():
            pid = t.parent_id if t.parent_id in self.by_id else None
            self.children[pid].append(t.id)
        for k in self.children:
            self.children[k].sort(key=lambda i: (self.by_id[i].sort_order or 0, i))
        self.order: list[int] = []
        self.depth: dict[int, int] = {}
        self.wbs: dict[int, str] = {}
        self.eff_assignee: dict[int, Optional[int]] = {}

        def walk(pid: Optional[int], depth: int, prefix: str, inherited: Optional[int]) -> None:
            for i, tid in enumerate(self.children.get(pid, []), start=1):
                t = self.by_id[tid]
                self.order.append(tid)
                self.depth[tid] = depth
                self.wbs[tid] = f"{prefix}{i}"
                eff = t.assignee_id if t.assignee_id is not None else inherited
                self.eff_assignee[tid] = eff
                walk(tid, depth + 1, f"{prefix}{i}.", eff)

        walk(None, 0, "", None)
        self._weights: dict[int, float] = {}

    @property
    def roots(self) -> list[int]:
        return self.children.get(None, [])

    def is_leaf(self, tid: int) -> bool:
        return not self.children.get(tid)

    @property
    def leaves(self) -> list[int]:
        return [t for t in self.order if self.is_leaf(t)]

    def path(self, tid: int) -> list[str]:
        out: list[str] = []
        cur = self.by_id.get(tid)
        while cur is not None and cur.parent_id in self.by_id:
            cur = self.by_id[cur.parent_id]
            out.append(cur.name)
        return list(reversed(out))

    def weight(self, tid: int) -> float:
        if tid in self._weights:
            return self._weights[tid]
        t = self.by_id[tid]
        if t.weight is not None:
            w = float(t.weight)
        elif t.is_milestone:
            w = 0.0
        elif not self.is_leaf(tid):
            w = sum(self.weight(c) for c in self.children[tid])
        elif t.duration_days is not None:
            w = float(t.duration_days)
        else:
            w = 1.0
        self._weights[tid] = w
        return w

    def _combine(self, ids: list[int], values: dict[int, float]) -> float:
        if not ids:
            return 0.0
        total_w = sum(self.weight(c) for c in ids)
        if total_w > 0:
            return sum(values.get(c, 0.0) * self.weight(c) for c in ids) / total_w
        return sum(values.get(c, 0.0) for c in ids) / len(ids)

    def rollup(self, leaf_values: dict[int, float]) -> dict[int, float]:
        """Return value for every node given values for leaves."""
        out: dict[int, float] = {}
        for tid in reversed(self.order):  # children appear after parents in order
            if self.is_leaf(tid):
                out[tid] = leaf_values.get(tid, 0.0)
            else:
                out[tid] = self._combine(self.children[tid], out)
        return out

    def total(self, node_values: dict[int, float]) -> float:
        return self._combine(self.roots, node_values)


# ----------------------------------------------------------------- percents
def latest_percents(db: Session, task_ids: Iterable[int], as_of: Optional[date] = None) -> dict[int, float]:
    """Latest cumulative percent per task (optionally with week_start <= as_of)."""
    ids = list(task_ids)
    if not ids:
        return {}
    q = select(m.ProgressLog).where(m.ProgressLog.task_id.in_(ids))
    if as_of is not None:
        q = q.where(m.ProgressLog.week_start <= as_of)
    out: dict[int, tuple[date, float]] = {}
    for log in db.scalars(q):
        cur = out.get(log.task_id)
        if cur is None or log.week_start > cur[0]:
            out[log.task_id] = (log.week_start, float(log.percent_complete or 0))
    return {k: v[1] for k, v in out.items()}


def leaf_planned_percent(task: m.Task, person_id: Optional[int], at: date, cal: Calendar) -> float:
    s, e = task.computed_start, task.computed_end
    if s is None or e is None:
        return 0.0
    if at < s:
        return 0.0
    if at >= e:
        return 100.0
    total = cal.working_days_in(person_id, s, e)
    if total <= 0:
        return 100.0 * (at - s).days / max(1, (e - s).days + 1)
    return 100.0 * cal.working_days_in(person_id, s, at) / total


def health_of(actual: float, planned: float, end: Optional[date], today: date) -> str:
    variance = actual - planned
    if variance < -15 or (end is not None and today > end and actual < 100 - 1e-9):
        return HEALTH_LATE
    if variance < -5:
        return HEALTH_AT_RISK
    return HEALTH_ON_TRACK


@dataclass
class ProjectProgress:
    tree: ProjectTree
    percent: dict[int, float] = field(default_factory=dict)
    planned: dict[int, float] = field(default_factory=dict)
    project_percent: float = 0.0
    project_planned: float = 0.0
    start: Optional[date] = None
    end: Optional[date] = None

    @property
    def variance(self) -> float:
        return self.project_percent - self.project_planned

    def health(self, today: date) -> str:
        return health_of(self.project_percent, self.project_planned, self.end, today)

    def task_health(self, tid: int, today: date) -> str:
        t = self.tree.by_id[tid]
        return health_of(self.percent.get(tid, 0.0), self.planned.get(tid, 0.0), t.computed_end, today)


def project_progress(
    db: Session,
    project_id: int,
    today: Optional[date] = None,
    cal: Optional[Calendar] = None,
    tasks: Optional[list[m.Task]] = None,
) -> ProjectProgress:
    today = today or date.today()
    if tasks is None:
        tasks = list(db.scalars(select(m.Task).where(m.Task.project_id == project_id)))
    tree = ProjectTree(tasks)
    cal = cal or Calendar.load(db)
    actual_leaf = latest_percents(db, tree.leaves)
    planned_leaf = {
        tid: leaf_planned_percent(tree.by_id[tid], tree.eff_assignee.get(tid), today, cal) for tid in tree.leaves
    }
    pp = ProjectProgress(tree=tree)
    pp.percent = tree.rollup(actual_leaf)
    pp.planned = tree.rollup(planned_leaf)
    pp.project_percent = tree.total(pp.percent)
    pp.project_planned = tree.total(pp.planned)
    starts = [t.computed_start for t in tasks if t.computed_start]
    ends = [t.computed_end for t in tasks if t.computed_end]
    pp.start = min(starts) if starts else None
    pp.end = max(ends) if ends else None
    return pp
