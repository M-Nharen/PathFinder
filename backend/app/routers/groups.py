from datetime import date
from typing import Optional

from fastapi import APIRouter, Depends, File, Form, UploadFile
from sqlalchemy import delete, select
from sqlalchemy.orm import Session

from .. import models as m
from .. import schemas as s
from ..auth import admin_for_writes
from ..db import get_db
from ..errors import bad_request, not_found
from ..services.holiday_import import ImportError_, parse_holiday_file
from ..views import reschedule

router = APIRouter(tags=["groups"], dependencies=[Depends(admin_for_writes)])


def _group(db: Session, gid: int) -> m.CalendarGroup:
    g = db.get(m.CalendarGroup, gid)
    if g is None:
        raise not_found("Group", gid)
    return g


def _out(db: Session, g: m.CalendarGroup) -> s.GroupOut:
    out = s.GroupOut.model_validate(g)
    out.weekly_off = list(g.weekly_off or [])
    out.member_ids = sorted(db.scalars(select(m.PersonGroup.person_id).where(m.PersonGroup.group_id == g.id)))
    return out


@router.get("/groups", response_model=list[s.GroupOut])
def list_groups(db: Session = Depends(get_db)):
    return [_out(db, g) for g in db.scalars(select(m.CalendarGroup).order_by(m.CalendarGroup.name))]


@router.post("/groups", response_model=s.GroupOut, status_code=201)
def create_group(body: s.GroupCreate, db: Session = Depends(get_db)):
    g = m.CalendarGroup(**body.model_dump())
    db.add(g)
    db.commit()
    return _out(db, g)


@router.get("/groups/{group_id}", response_model=s.GroupOut)
def get_group(group_id: int, db: Session = Depends(get_db)):
    return _out(db, _group(db, group_id))


@router.patch("/groups/{group_id}", response_model=s.GroupOut)
def update_group(group_id: int, body: s.GroupUpdate, db: Session = Depends(get_db)):
    g = _group(db, group_id)
    for k, v in body.model_dump(exclude_unset=True).items():
        if v is not None:
            setattr(g, k, v)
    db.flush()
    reschedule(db)
    db.commit()
    return _out(db, g)


@router.delete("/groups/{group_id}", status_code=204)
def delete_group(group_id: int, db: Session = Depends(get_db)):
    g = _group(db, group_id)
    db.delete(g)
    db.flush()
    db.expire_all()
    reschedule(db)
    db.commit()


@router.post("/groups/{group_id}/members", response_model=s.GroupOut)
def set_members(group_id: int, body: s.GroupMembersIn, db: Session = Depends(get_db)):
    g = _group(db, group_id)
    for pid in body.person_ids:
        if db.get(m.Person, pid) is None:
            raise bad_request(f"Person {pid} not found", "invalid_person")
    db.execute(delete(m.PersonGroup).where(m.PersonGroup.group_id == group_id))
    for pid in sorted(set(body.person_ids)):
        db.add(m.PersonGroup(person_id=pid, group_id=group_id))
    db.flush()
    reschedule(db)
    db.commit()
    return _out(db, g)


# ---------------------------------------------------------------- holidays
@router.get("/holidays", response_model=list[s.HolidayOut])
def list_holidays(group_id: Optional[int] = None, year: Optional[int] = None, db: Session = Depends(get_db)):
    q = select(m.Holiday)
    if group_id is not None:
        q = q.where(m.Holiday.group_id == group_id)
    if year is not None:
        q = q.where(m.Holiday.date >= date(year, 1, 1), m.Holiday.date <= date(year, 12, 31))
    return list(db.scalars(q.order_by(m.Holiday.date, m.Holiday.id)))


@router.post("/holidays", response_model=s.HolidayOut, status_code=201)
def create_holiday(body: s.HolidayCreate, db: Session = Depends(get_db)):
    _group(db, body.group_id)
    existing = db.scalars(
        select(m.Holiday).where(m.Holiday.group_id == body.group_id, m.Holiday.date == body.date)
    ).first()
    if existing:
        existing.name = body.name
        h = existing
    else:
        h = m.Holiday(**body.model_dump())
        db.add(h)
    db.flush()
    reschedule(db)
    db.commit()
    return h


@router.delete("/holidays/{holiday_id}", status_code=204)
def delete_holiday(holiday_id: int, db: Session = Depends(get_db)):
    h = db.get(m.Holiday, holiday_id)
    if h is None:
        raise not_found("Holiday", holiday_id)
    db.delete(h)
    db.flush()
    reschedule(db)
    db.commit()


@router.post("/holidays/import", response_model=s.HolidayImportOut)
async def import_holidays(group_id: int = Form(...), file: UploadFile = File(...), db: Session = Depends(get_db)):
    _group(db, group_id)
    data = await file.read()
    try:
        rows = parse_holiday_file(file.filename or "", data)
    except ImportError_ as e:
        raise bad_request(str(e), "invalid_file")
    existing = {h.date for h in db.scalars(select(m.Holiday).where(m.Holiday.group_id == group_id))}
    created: list[m.Holiday] = []
    skipped = 0
    for d, name in rows:
        if d in existing:
            skipped += 1
            continue
        existing.add(d)
        h = m.Holiday(date=d, name=name[:200], group_id=group_id)
        db.add(h)
        created.append(h)
    db.flush()
    reschedule(db)
    db.commit()
    return s.HolidayImportOut(
        created=len(created), skipped=skipped, holidays=[s.HolidayOut.model_validate(h) for h in created]
    )
