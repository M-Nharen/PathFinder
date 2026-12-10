"""Shared builders for API response objects (tasks/projects with derived fields)."""
from __future__ import annotations

from datetime import date
from typing import Iterable, Optional

from sqlalchemy import select
from sqlalchemy.orm import Session

from . import models as m
from . import schemas as s
from .services.calendar import Calendar
from .services.rollup import ProjectProgress, project_progress
from .services.scheduler import CycleError, reschedule_all, reschedule_project


def today() -> date:
    return date.today()


def task_out(t: m.Task, pp: ProjectProgress) -> s.TaskOut:
    tree = pp.tree
    out = s.TaskOut.model_validate(t)
    out.depth = tree.depth.get(t.id, 0)
    out.wbs = tree.wbs.get(t.id, "")
    out.has_children = not tree.is_leaf(t.id)
    out.effective_assignee_id = tree.eff_assignee.get(t.id)
    out.percent = round(pp.percent.get(t.id, 0.0), 2)
    out.planned_percent = round(pp.planned.get(t.id, 0.0), 2)
    out.effective_weight = tree.weight(t.id)
    return out


def task_outs(pp: ProjectProgress, ids: Optional[Iterable[int]] = None) -> list[s.TaskOut]:
    tree = pp.tree
    wanted = set(ids) if ids is not None else None
    return [task_out(tree.by_id[tid], pp) for tid in tree.order if wanted is None or tid in wanted]


def project_out(db: Session, p: m.Project, cal: Calendar, ref: Optional[date] = None) -> s.ProjectOut:
    ref = ref or today()
    pp = project_progress(db, p.id, ref, cal)
    tree = pp.tree
    out = s.ProjectOut.model_validate(p)
    out.computed_start = pp.start
    out.computed_end = pp.end
    out.percent = round(pp.project_percent, 2)
    out.planned_percent = round(pp.project_planned, 2)
    out.variance = round(pp.variance, 2)
    out.health = pp.health(ref) if tree.order else "on_track"
    out.task_count = len(tree.order)
    leaves = tree.leaves
    out.leaf_count = len(leaves)
    out.done_count = sum(1 for tid in leaves if pp.percent.get(tid, 0) >= 100 or tree.by_id[tid].status == "done")
    out.conflict_count = sum(1 for t in tree.by_id.values() if t.conflict)
    people = []
    for tid in tree.order:
        pid = tree.eff_assignee.get(tid)
        if pid is not None and pid not in people:
            people.append(pid)
    out.people_ids = people
    upcoming = sorted(
        (
            t
            for t in tree.by_id.values()
            if t.is_milestone and t.computed_start and pp.percent.get(t.id, 0) < 100 and t.status != "done"
        ),
        key=lambda t: t.computed_start,
    )
    if upcoming:
        mm = upcoming[0]
        out.next_milestone = s.NextMilestone(id=mm.id, name=mm.name, date=mm.computed_start)
    return out


def reschedule(db: Session, project_ids: Optional[Iterable[int]] = None) -> None:
    """Re-run the scheduler for the given projects (or all) after a mutation."""
    if project_ids is None:
        reschedule_all(db)
        return
    cal = Calendar.load(db)
    for pid in set(project_ids):
        if pid is None:
            continue
        try:
            reschedule_project(db, pid, cal)
        except CycleError:
            pass


def people_group_ids(db: Session) -> dict[int, list[int]]:
    out: dict[int, list[int]] = {}
    for pg in db.scalars(select(m.PersonGroup)):
        out.setdefault(pg.person_id, []).append(pg.group_id)
    return out


def person_out(p: m.Person, group_ids: Optional[list[int]] = None) -> s.PersonOut:
    out = s.PersonOut.model_validate(p)
    out.group_ids = sorted(group_ids or [])
    return out
