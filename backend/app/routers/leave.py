from datetime import date
from typing import Optional

from fastapi import APIRouter, Depends, Query
from sqlalchemy import select
from sqlalchemy.orm import Session

from .. import models as m
from .. import schemas as s
from ..auth import admin_for_writes
from ..db import get_db
from ..errors import APIError, bad_request, not_found
from ..services.calendar import Calendar
from ..services.leave import balances, leave_days
from ..views import reschedule, today

router = APIRouter(tags=["leave"], dependencies=[Depends(admin_for_writes)])


def _leave_out(cal: Calendar, lv: m.Leave) -> s.LeaveOut:
    out = s.LeaveOut.model_validate(lv)
    out.days = leave_days(cal, lv)
    return out


def _check_refs(db: Session, person_id: Optional[int], leave_type_id: Optional[int]) -> None:
    if person_id is not None and db.get(m.Person, person_id) is None:
        raise bad_request(f"Person {person_id} not found", "invalid_person")
    if leave_type_id is not None and db.get(m.LeaveType, leave_type_id) is None:
        raise bad_request(f"Leave type {leave_type_id} not found", "invalid_leave_type")


# ------------------------------------------------------------- leave types
@router.get("/leave-types", response_model=list[s.LeaveTypeOut])
def list_leave_types(db: Session = Depends(get_db)):
    return list(db.scalars(select(m.LeaveType).order_by(m.LeaveType.id)))


@router.post("/leave-types", response_model=s.LeaveTypeOut, status_code=201)
def create_leave_type(body: s.LeaveTypeCreate, db: Session = Depends(get_db)):
    t = m.LeaveType(**body.model_dump())
    db.add(t)
    db.commit()
    return t


@router.patch("/leave-types/{type_id}", response_model=s.LeaveTypeOut)
def update_leave_type(type_id: int, body: s.LeaveTypeUpdate, db: Session = Depends(get_db)):
    t = db.get(m.LeaveType, type_id)
    if t is None:
        raise not_found("Leave type", type_id)
    for k, v in body.model_dump(exclude_unset=True).items():
        if v is not None:
            setattr(t, k, v)
    db.commit()
    return t


@router.delete("/leave-types/{type_id}", status_code=204)
def delete_leave_type(type_id: int, db: Session = Depends(get_db)):
    t = db.get(m.LeaveType, type_id)
    if t is None:
        raise not_found("Leave type", type_id)
    db.delete(t)
    db.flush()
    db.expire_all()
    reschedule(db)
    db.commit()


# ------------------------------------------------------------------- leave
@router.get("/leave/balances", response_model=list[s.LeaveBalanceRow])
def leave_balances(year: Optional[int] = None, person_id: Optional[int] = None, db: Session = Depends(get_db)):
    year = year or today().year
    return [s.LeaveBalanceRow(**r) for r in balances(db, year, person_ids=[person_id] if person_id else None)]


@router.get("/leave", response_model=list[s.LeaveOut])
def list_leave(
    person_id: Optional[int] = None,
    frm: Optional[date] = Query(None, alias="from"),
    to: Optional[date] = None,
    db: Session = Depends(get_db),
):
    q = select(m.Leave)
    if person_id is not None:
        q = q.where(m.Leave.person_id == person_id)
    if frm is not None:
        q = q.where(m.Leave.end_date >= frm)
    if to is not None:
        q = q.where(m.Leave.start_date <= to)
    cal = Calendar.load(db)
    return [_leave_out(cal, lv) for lv in db.scalars(q.order_by(m.Leave.start_date, m.Leave.id))]


@router.post("/leave", response_model=s.LeaveOut, status_code=201)
def create_leave(body: s.LeaveCreate, db: Session = Depends(get_db)):
    _check_refs(db, body.person_id, body.leave_type_id)
    lv = m.Leave(**body.model_dump())
    db.add(lv)
    db.flush()
    reschedule(db)
    db.commit()
    return _leave_out(Calendar.load(db), lv)


@router.get("/leave/{leave_id}", response_model=s.LeaveOut)
def get_leave(leave_id: int, db: Session = Depends(get_db)):
    lv = db.get(m.Leave, leave_id)
    if lv is None:
        raise not_found("Leave", leave_id)
    return _leave_out(Calendar.load(db), lv)


@router.patch("/leave/{leave_id}", response_model=s.LeaveOut)
def update_leave(leave_id: int, body: s.LeaveUpdate, db: Session = Depends(get_db)):
    lv = db.get(m.Leave, leave_id)
    if lv is None:
        raise not_found("Leave", leave_id)
    data = {k: v for k, v in body.model_dump(exclude_unset=True).items() if v is not None}
    _check_refs(db, data.get("person_id"), data.get("leave_type_id"))
    for k, v in data.items():
        setattr(lv, k, v)
    if lv.end_date < lv.start_date:
        db.rollback()
        raise APIError(422, "end_date must be on or after start_date", "validation_error")
    if lv.half_day != "none" and lv.start_date != lv.end_date:
        db.rollback()
        raise APIError(422, "half_day is only valid when start_date == end_date", "validation_error")
    db.flush()
    reschedule(db)
    db.commit()
    return _leave_out(Calendar.load(db), lv)


@router.delete("/leave/{leave_id}", status_code=204)
def delete_leave(leave_id: int, db: Session = Depends(get_db)):
    lv = db.get(m.Leave, leave_id)
    if lv is None:
        raise not_found("Leave", leave_id)
    db.delete(lv)
    db.flush()
    reschedule(db)
    db.commit()


@router.put("/leave-quotas", response_model=s.LeaveQuotaOut)
def put_leave_quota(body: s.LeaveQuotaIn, db: Session = Depends(get_db)):
    _check_refs(db, body.person_id, body.leave_type_id)
    q = db.scalars(
        select(m.LeaveQuota).where(
            m.LeaveQuota.person_id == body.person_id,
            m.LeaveQuota.leave_type_id == body.leave_type_id,
            m.LeaveQuota.year == body.year,
        )
    ).first()
    if q is None:
        q = m.LeaveQuota(**body.model_dump())
        db.add(q)
    else:
        q.quota_days = body.quota_days
    db.commit()
    return q


@router.get("/leave-quotas", response_model=list[s.LeaveQuotaOut])
def list_leave_quotas(year: Optional[int] = None, person_id: Optional[int] = None, db: Session = Depends(get_db)):
    q = select(m.LeaveQuota)
    if year is not None:
        q = q.where(m.LeaveQuota.year == year)
    if person_id is not None:
        q = q.where(m.LeaveQuota.person_id == person_id)
    return list(db.scalars(q.order_by(m.LeaveQuota.id)))
