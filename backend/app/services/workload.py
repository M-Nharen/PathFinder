"""Person workload: load vs capacity per day — SPEC §4 "Workload"."""
from __future__ import annotations

from collections import defaultdict
from dataclasses import dataclass
from datetime import date
from typing import Iterable, Optional

from sqlalchemy import select
from sqlalchemy.orm import Session

from .. import models as m
from .calendar import Calendar, daterange
from .rollup import ProjectTree

OVERLOAD_EPS = 0.01


@dataclass
class Assignment:
    task: m.Task
    project: m.Project
    person_id: int

    @property
    def allocation(self) -> float:
        return (self.task.allocation_pct if self.task.allocation_pct is not None else 100.0) / 100.0

    def covers(self, d: date) -> bool:
        s, e = self.task.computed_start, self.task.computed_end
        return s is not None and e is not None and s <= d <= e


def assignments(
    db: Session,
    person_ids: Optional[Iterable[int]] = None,
    include_archived: bool = False,
    include_milestones: bool = False,
) -> dict[int, list[Assignment]]:
    """Leaf tasks per *effective* assignee across all projects."""
    wanted = set(person_ids) if person_ids is not None else None
    projects = {p.id: p for p in db.scalars(select(m.Project))}
    by_project: dict[int, list[m.Task]] = defaultdict(list)
    for t in db.scalars(select(m.Task)):
        by_project[t.project_id].append(t)
    out: dict[int, list[Assignment]] = defaultdict(list)
    for pid, tasks in by_project.items():
        proj = projects.get(pid)
        if proj is None or (proj.status == "archived" and not include_archived):
            continue
        tree = ProjectTree(tasks)
        for tid in tree.leaves:
            person = tree.eff_assignee.get(tid)
            if person is None or (wanted is not None and person not in wanted):
                continue
            t = tree.by_id[tid]
            if t.is_milestone and not include_milestones:
                continue
            out[person].append(Assignment(t, proj, person))
    return out


def load_on(cal: Calendar, person_id: int, d: date, items: list[Assignment]) -> tuple[float, list[Assignment]]:
    """Load counts only on days the person can work (capacity > 0)."""
    if not cal.is_working_day(person_id, d):
        return 0.0, []
    active = [a for a in items if a.covers(d)]
    return sum(a.allocation for a in active), active


def is_overloaded(load: float, capacity: float) -> bool:
    return load > capacity + OVERLOAD_EPS


def workload_matrix(db: Session, start: date, end: date, cal: Optional[Calendar] = None,
                    person_ids: Optional[Iterable[int]] = None) -> dict[int, dict[date, tuple[float, float]]]:
    cal = cal or Calendar.load(db)
    q = select(m.Person).order_by(m.Person.name)
    people = [p for p in db.scalars(q) if person_ids is None or p.id in set(person_ids)]
    asg = assignments(db, [p.id for p in people])
    out: dict[int, dict[date, tuple[float, float]]] = {}
    for p in people:
        row = {}
        for d in daterange(start, end):
            load, _ = load_on(cal, p.id, d, asg.get(p.id, []))
            row[d] = (round(cal.capacity(p.id, d), 4), round(load, 4))
        out[p.id] = row
    return out
