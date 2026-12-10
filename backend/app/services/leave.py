"""Leave balances: quota (per-person override or type default), used, remaining."""
from __future__ import annotations

from datetime import date
from typing import Iterable, Optional

from sqlalchemy import select
from sqlalchemy.orm import Session

from .. import models as m
from .calendar import Calendar


def leave_days(cal: Calendar, lv: m.Leave, year: Optional[int] = None) -> float:
    clip_from = date(year, 1, 1) if year else None
    clip_to = date(year, 12, 31) if year else None
    return cal.leave_days_counted(lv.person_id, lv.start_date, lv.end_date, lv.half_day or "none", clip_from, clip_to)


def balances(db: Session, year: int, cal: Optional[Calendar] = None,
             person_ids: Optional[Iterable[int]] = None) -> list[dict]:
    cal = cal or Calendar.load(db)
    people = list(db.scalars(select(m.Person).order_by(m.Person.name)))
    if person_ids is not None:
        wanted = set(person_ids)
        people = [p for p in people if p.id in wanted]
    types = list(db.scalars(select(m.LeaveType).order_by(m.LeaveType.id)))
    overrides = {
        (q.person_id, q.leave_type_id): q.quota_days
        for q in db.scalars(select(m.LeaveQuota).where(m.LeaveQuota.year == year))
    }
    used: dict[tuple[int, int], float] = {}
    y0, y1 = date(year, 1, 1), date(year, 12, 31)
    for lv in db.scalars(select(m.Leave).where(m.Leave.start_date <= y1, m.Leave.end_date >= y0)):
        key = (lv.person_id, lv.leave_type_id)
        used[key] = used.get(key, 0.0) + leave_days(cal, lv, year)
    rows = []
    for p in people:
        for t in types:
            quota = float(overrides.get((p.id, t.id), t.annual_quota_days or 0))
            u = used.get((p.id, t.id), 0.0)
            rows.append(
                dict(
                    person_id=p.id,
                    leave_type_id=t.id,
                    leave_type_name=t.name,
                    year=year,
                    quota=quota,
                    used=u,
                    remaining=quota - u,
                )
            )
    return rows
