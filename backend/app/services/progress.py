"""Weekly progress logging (absolute or "+X" delta) — SPEC §4 "Progress"."""
from __future__ import annotations

from datetime import date
from typing import Optional

from sqlalchemy import select
from sqlalchemy.orm import Session

from .. import models as m
from .calendar import monday_of
from .rollup import clamp_pct


class ProgressError(ValueError):
    pass


def previous_cumulative(db: Session, task_id: int, week_start: date) -> float:
    """Latest cumulative percent logged strictly before ``week_start``."""
    log = db.scalars(
        select(m.ProgressLog)
        .where(m.ProgressLog.task_id == task_id, m.ProgressLog.week_start < week_start)
        .order_by(m.ProgressLog.week_start.desc())
        .limit(1)
    ).first()
    return float(log.percent_complete) if log else 0.0


def is_leaf(db: Session, task_id: int) -> bool:
    return db.scalars(select(m.Task.id).where(m.Task.parent_id == task_id).limit(1)).first() is None


def log_progress(
    db: Session,
    task_id: int,
    week_start: date,
    percent_complete: Optional[float] = None,
    delta: Optional[float] = None,
    note: Optional[str] = None,
    auto_status: bool = True,
) -> m.ProgressLog:
    task = db.get(m.Task, task_id)
    if task is None:
        raise ProgressError(f"Task {task_id} not found")
    if not is_leaf(db, task_id):
        raise ProgressError(f"Task {task_id} has subtasks; progress is rolled up from leaves")
    if percent_complete is None and delta is None:
        raise ProgressError("Provide percent_complete or delta")
    week_start = monday_of(week_start)
    if delta is not None and percent_complete is None:
        cumulative = clamp_pct(previous_cumulative(db, task_id, week_start) + float(delta))
        delta_entered: Optional[float] = float(delta)
    else:
        cumulative = clamp_pct(float(percent_complete))
        delta_entered = None

    log = db.scalars(
        select(m.ProgressLog).where(m.ProgressLog.task_id == task_id, m.ProgressLog.week_start == week_start)
    ).first()
    if log is None:
        log = m.ProgressLog(task_id=task_id, week_start=week_start, note=note or "")
        db.add(log)
    log.percent_complete = cumulative
    log.delta_entered = delta_entered
    if note is not None:
        log.note = note
    log.logged_at = m.utcnow()

    if auto_status:
        latest = db.scalars(
            select(m.ProgressLog)
            .where(m.ProgressLog.task_id == task_id, m.ProgressLog.week_start > week_start)
            .limit(1)
        ).first()
        current = cumulative if latest is None else float(latest.percent_complete)
        if current >= 100:
            task.status = "done"
        elif current > 0:
            task.status = "in_progress"
        elif task.status in ("in_progress", "done"):
            task.status = "not_started"
    db.flush()
    return log
