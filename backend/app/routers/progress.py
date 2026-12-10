from datetime import date, timedelta
from typing import Optional

from fastapi import APIRouter, Body, Depends
from sqlalchemy import select
from sqlalchemy.orm import Session

from .. import models as m
from .. import schemas as s
from ..auth import admin_for_writes
from ..db import get_db
from ..errors import bad_request
from ..services.calendar import Calendar, monday_of
from ..services.progress import ProgressError, log_progress
from ..services.rollup import ProjectTree, latest_percents, leaf_planned_percent, project_progress
from ..views import task_out, today

router = APIRouter(tags=["progress"], dependencies=[Depends(admin_for_writes)])


@router.get("/progress/week", response_model=s.ProgressWeekOut)
def progress_week(week_start: Optional[date] = None, db: Session = Depends(get_db)):
    """Leaf tasks active in the week, plus unfinished overdue leaves (so they can be updated)."""
    ws = monday_of(week_start or today())
    we = ws + timedelta(days=6)
    cal = Calendar.load(db)
    projects = {p.id: p for p in db.scalars(select(m.Project)) if p.status != "archived"}
    tasks = [t for t in db.scalars(select(m.Task)) if t.project_id in projects]
    by_project: dict[int, list[m.Task]] = {}
    for t in tasks:
        by_project.setdefault(t.project_id, []).append(t)
    rows: list[s.ProgressWeekRow] = []
    for pid in sorted(by_project, key=lambda i: projects[i].name.lower()):
        tree = ProjectTree(by_project[pid])
        leaves = tree.leaves
        current = latest_percents(db, leaves)
        logs: dict[int, list[m.ProgressLog]] = {}
        for log in db.scalars(
            select(m.ProgressLog).where(m.ProgressLog.task_id.in_(leaves)).order_by(m.ProgressLog.week_start)
        ):
            logs.setdefault(log.task_id, []).append(log)
        for tid in leaves:
            t = tree.by_id[tid]
            if t.computed_start is None or t.computed_end is None:
                continue
            overlaps = t.computed_start <= we and t.computed_end >= ws
            hist = logs.get(tid, [])
            this_week = next((lg for lg in hist if lg.week_start == ws), None)
            prev = [lg for lg in hist if lg.week_start < ws]
            prev_pct = float(prev[-1].percent_complete) if prev else 0.0
            overdue = t.computed_end < ws and prev_pct < 100 and t.status != "done"
            if not (overlaps or overdue or this_week):
                continue
            rows.append(
                s.ProgressWeekRow(
                    task_id=tid,
                    project_id=pid,
                    project_name=projects[pid].name,
                    project_code=projects[pid].code,
                    project_color=projects[pid].color,
                    name=t.name,
                    path=tree.path(tid),
                    effective_assignee_id=tree.eff_assignee.get(tid),
                    computed_start=t.computed_start,
                    computed_end=t.computed_end,
                    status=t.status,
                    is_milestone=t.is_milestone,
                    percent=current.get(tid, 0.0),
                    previous_percent=prev_pct,
                    planned_percent=round(leaf_planned_percent(t, tree.eff_assignee.get(tid), we, cal), 2),
                    this_week=s.ProgressLogOut.model_validate(this_week) if this_week else None,
                    last_log=s.ProgressLogOut.model_validate(hist[-1]) if hist else None,
                )
            )
    return s.ProgressWeekOut(week_start=ws, week_end=we, tasks=rows)


@router.put("/progress", response_model=s.ProgressBatchOut)
def put_progress(entries: list[s.ProgressEntry] = Body(...), db: Session = Depends(get_db)):
    logs: list[m.ProgressLog] = []
    try:
        for e in entries:
            logs.append(log_progress(db, e.task_id, e.week_start, e.percent_complete, e.delta, e.note))
    except ProgressError as exc:
        db.rollback()
        raise bad_request(str(exc), "invalid_progress")
    db.commit()
    task_ids = {lg.task_id for lg in logs}
    project_ids = {db.get(m.Task, tid).project_id for tid in task_ids}
    out_tasks = []
    t0 = today()
    for pid in project_ids:
        pp = project_progress(db, pid, t0)
        out_tasks += [task_out(pp.tree.by_id[tid], pp) for tid in pp.tree.order if tid in task_ids]
    return s.ProgressBatchOut(logs=[s.ProgressLogOut.model_validate(lg) for lg in logs], tasks=out_tasks)
