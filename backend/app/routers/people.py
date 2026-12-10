from datetime import date, timedelta
from typing import Optional

from fastapi import APIRouter, Depends, Query
from sqlalchemy import delete, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from .. import models as m
from .. import schemas as s
from ..auth import admin_for_writes
from ..db import get_db
from ..errors import bad_request, conflict, not_found
from ..services.calendar import Calendar, daterange
from ..services.leave import balances
from ..services.rollup import latest_percents
from ..services.workload import assignments, is_overloaded, load_on, workload_matrix
from ..views import people_group_ids, person_out, reschedule, today

router = APIRouter(tags=["people"], dependencies=[Depends(admin_for_writes)])

MAX_RANGE_DAYS = 800


def _person(db: Session, person_id: int) -> m.Person:
    p = db.get(m.Person, person_id)
    if p is None:
        raise not_found("Person", person_id)
    return p


def _range(frm: Optional[date], to: Optional[date], default_days: int = 13) -> tuple[date, date]:
    if frm is None:
        t = today()
        frm = t - timedelta(days=t.weekday())
    if to is None:
        to = frm + timedelta(days=default_days)
    if to < frm:
        raise bad_request("'to' must be on or after 'from'", "invalid_range")
    if (to - frm).days > MAX_RANGE_DAYS:
        raise bad_request(f"Range too large (max {MAX_RANGE_DAYS} days)", "invalid_range")
    return frm, to


def _set_groups(db: Session, person_id: int, group_ids: list[int]) -> None:
    for gid in group_ids:
        if db.get(m.CalendarGroup, gid) is None:
            raise bad_request(f"Group {gid} not found", "invalid_group")
    db.execute(delete(m.PersonGroup).where(m.PersonGroup.person_id == person_id))
    for gid in sorted(set(group_ids)):
        db.add(m.PersonGroup(person_id=person_id, group_id=gid))


def _commit(db: Session) -> None:
    try:
        db.flush()
    except IntegrityError:
        db.rollback()
        raise conflict("Employee number already in use", "duplicate_employee_no")
    db.commit()


@router.get("/people", response_model=list[s.PersonOut])
def list_people(db: Session = Depends(get_db)):
    groups = people_group_ids(db)
    return [person_out(p, groups.get(p.id)) for p in db.scalars(select(m.Person).order_by(m.Person.name))]


@router.post("/people", response_model=s.PersonOut, status_code=201)
def create_person(body: s.PersonCreate, db: Session = Depends(get_db)):
    data = body.model_dump()
    group_ids = data.pop("group_ids")
    if db.scalars(select(m.Person).where(m.Person.employee_no == data["employee_no"])).first():
        raise conflict("Employee number already in use", "duplicate_employee_no")
    p = m.Person(**data)
    db.add(p)
    db.flush()
    if group_ids:
        _set_groups(db, p.id, group_ids)
    _commit(db)
    return person_out(p, people_group_ids(db).get(p.id))


@router.get("/people/{person_id}", response_model=s.PersonOut)
def get_person(person_id: int, db: Session = Depends(get_db)):
    return person_out(_person(db, person_id), people_group_ids(db).get(person_id))


@router.patch("/people/{person_id}", response_model=s.PersonOut)
def update_person(person_id: int, body: s.PersonUpdate, db: Session = Depends(get_db)):
    p = _person(db, person_id)
    data = body.model_dump(exclude_unset=True)
    group_ids = data.pop("group_ids", None)
    if "employee_no" in data and data["employee_no"] != p.employee_no:
        if db.scalars(select(m.Person).where(m.Person.employee_no == data["employee_no"])).first():
            raise conflict("Employee number already in use", "duplicate_employee_no")
    for k, v in data.items():
        if v is None and k not in ("email",):
            continue
        setattr(p, k, v)
    if group_ids is not None:
        _set_groups(db, p.id, group_ids)
        db.flush()
        reschedule(db)
    _commit(db)
    return person_out(p, people_group_ids(db).get(p.id))


@router.delete("/people/{person_id}", status_code=204)
def delete_person(person_id: int, db: Session = Depends(get_db)):
    p = _person(db, person_id)
    db.execute(m.Task.__table__.update().where(m.Task.assignee_id == person_id).values(assignee_id=None))
    db.delete(p)
    db.flush()
    db.expire_all()
    reschedule(db)
    db.commit()


@router.get("/people/{person_id}/schedule", response_model=s.PersonScheduleOut)
def person_schedule(
    person_id: int,
    frm: Optional[date] = Query(None, alias="from"),
    to: Optional[date] = None,
    db: Session = Depends(get_db),
):
    _person(db, person_id)
    frm, to = _range(frm, to, 6)
    cal = Calendar.load(db)
    items = assignments(db, [person_id]).get(person_id, [])
    loans_by_id = {ln.id: ln for ln in db.scalars(select(m.Loan).where(m.Loan.person_id == person_id))}
    days = []
    for d in daterange(frm, to):
        cap = cal.capacity(person_id, d)
        load, active = load_on(cal, person_id, d, items)
        lv = cal.leave_on(person_id, d)
        days.append(
            s.ScheduleDay(
                date=d,
                capacity=round(cap, 4),
                load=round(load, 4),
                overloaded=is_overloaded(load, cap),
                weekly_off=cal.is_weekly_off(person_id, d),
                tasks=[
                    s.DayTask(task_id=a.task.id, project_id=a.project.id, name=a.task.name, allocation=a.allocation)
                    for a in active
                ],
                leave=s.DayLeave(id=lv.leave_id, leave_type_id=lv.leave_type_id, half_day=lv.half_day) if lv else None,
                holiday=cal.holiday(person_id, d),
                loans=[
                    s.DayLoan(id=ln.id, allocation_pct=ln.allocation_pct,
                              destination_project_id=ln.destination_project_id,
                              destination_label=ln.destination_label)
                    for ln in (loans_by_id[x.loan_id] for x in cal.loans_on(person_id, d))
                ],
            )
        )
    return s.PersonScheduleOut(person_id=person_id, days=days)


@router.get("/people/{person_id}/summary", response_model=s.PersonSummaryOut)
def person_summary(person_id: int, db: Session = Depends(get_db)):
    p = _person(db, person_id)
    t0 = today()
    cal = Calendar.load(db)
    items = assignments(db, [person_id], include_milestones=True).get(person_id, [])
    pct = latest_percents(db, [a.task.id for a in items])

    def row(a):
        return s.SummaryTask(
            task_id=a.task.id, project_id=a.project.id, project_name=a.project.name, name=a.task.name,
            start=a.task.computed_start, end=a.task.computed_end, percent=pct.get(a.task.id, 0.0),
            status=a.task.status, allocation_pct=a.task.allocation_pct,
        )

    def done(a):
        return pct.get(a.task.id, 0.0) >= 100 or a.task.status == "done"

    active, upcoming, overdue = [], [], []
    for a in sorted(items, key=lambda a: (a.task.computed_start or date.max, a.task.id)):
        s_, e_ = a.task.computed_start, a.task.computed_end
        if done(a) or s_ is None or e_ is None:
            continue
        if e_ < t0:
            overdue.append(row(a))
        elif s_ <= t0 or a.task.status == "in_progress":
            active.append(row(a))
        elif s_ <= t0 + timedelta(days=14):
            upcoming.append(row(a))
    loans = list(
        db.scalars(
            select(m.Loan).where(m.Loan.person_id == person_id, m.Loan.end_date >= t0).order_by(m.Loan.start_date)
        )
    )
    return s.PersonSummaryOut(
        person=person_out(p, people_group_ids(db).get(p.id)),
        active_tasks=active,
        upcoming=upcoming,
        overdue=overdue,
        leave_balance=[s.LeaveBalanceRow(**r) for r in balances(db, t0.year, cal, [person_id])],
        loans=[s.LoanOut.model_validate(x) for x in loans],
    )


@router.get("/workload", response_model=s.WorkloadOut)
def workload(
    frm: Optional[date] = Query(None, alias="from"),
    to: Optional[date] = None,
    group_id: Optional[int] = None,
    project_id: Optional[int] = None,
    db: Session = Depends(get_db),
):
    frm, to = _range(frm, to, 27)
    person_ids = None
    if group_id is not None:
        person_ids = [pg.person_id for pg in db.scalars(select(m.PersonGroup).where(m.PersonGroup.group_id == group_id))]
    if project_id is not None:
        in_proj = {pid for pid, items in assignments(db).items() if any(a.project.id == project_id for a in items)}
        person_ids = [pid for pid in (person_ids if person_ids is not None else in_proj) if pid in in_proj]
    matrix = workload_matrix(db, frm, to, person_ids=person_ids)
    names = {p.id: p.name for p in db.scalars(select(m.Person))}
    return s.WorkloadOut(
        start=frm,
        end=to,
        dates=list(daterange(frm, to)),
        people=[
            s.WorkloadRow(
                person_id=pid,
                name=names.get(pid, ""),
                days={d.isoformat(): s.WorkloadCell(capacity=c, load=l) for d, (c, l) in row.items()},
            )
            for pid, row in matrix.items()
        ],
    )
