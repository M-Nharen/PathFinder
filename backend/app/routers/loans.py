from collections import defaultdict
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
from ..services.calendar import Calendar, daterange
from ..services.workload import assignments
from ..views import reschedule, today

router = APIRouter(tags=["loans"], dependencies=[Depends(admin_for_writes)])


def _loan(db: Session, loan_id: int) -> m.Loan:
    ln = db.get(m.Loan, loan_id)
    if ln is None:
        raise not_found("Loan", loan_id)
    return ln


def _validate(db: Session, ln: m.Loan) -> None:
    if db.get(m.Person, ln.person_id) is None:
        raise bad_request(f"Person {ln.person_id} not found", "invalid_person")
    if ln.destination_project_id is not None and db.get(m.Project, ln.destination_project_id) is None:
        raise bad_request(f"Project {ln.destination_project_id} not found", "invalid_project")
    if ln.end_date < ln.start_date:
        raise APIError(422, "end_date must be on or after start_date", "validation_error")
    if ln.destination_project_id is None and not (ln.destination_label or "").strip():
        raise APIError(422, "Provide destination_project_id or destination_label", "validation_error")


@router.get("/loans/summary")
def loans_summary(
    frm: Optional[date] = Query(None, alias="from"),
    to: Optional[date] = None,
    db: Session = Depends(get_db),
):
    """Capacity (working days) lost to loans in the range.

    * ``per_person``: days lost per lent person
    * ``per_destination``: days given to each destination (internal project or label)
    * ``per_project``: days lost by each *source* project whose tasks the lent person
      was scheduled on (a day is split evenly over that person's concurrent projects)
    """
    t0 = today()
    frm = frm or date(t0.year, 1, 1)
    to = to or date(t0.year, 12, 31)
    if to < frm:
        raise bad_request("'to' must be on or after 'from'", "invalid_range")
    cal = Calendar.load(db)
    people = {p.id: p for p in db.scalars(select(m.Person))}
    projects = {p.id: p for p in db.scalars(select(m.Project))}
    loans = list(db.scalars(select(m.Loan).where(m.Loan.start_date <= to, m.Loan.end_date >= frm)))
    asg = assignments(db, {ln.person_id for ln in loans})
    per_person: dict[int, float] = defaultdict(float)
    per_dest: dict[str, dict] = {}
    per_project: dict[int, float] = defaultdict(float)
    total = 0.0
    for ln in loans:
        for d in daterange(max(ln.start_date, frm), min(ln.end_date, to)):
            base = cal.base_capacity(ln.person_id, d)
            if base <= 0:
                continue
            lost = base * min(ln.allocation_pct, 100) / 100.0
            total += lost
            per_person[ln.person_id] += lost
            key = f"p{ln.destination_project_id}" if ln.destination_project_id else f"l:{ln.destination_label}"
            entry = per_dest.setdefault(
                key,
                {
                    "destination_project_id": ln.destination_project_id,
                    "destination_label": ln.destination_label,
                    "name": projects[ln.destination_project_id].name
                    if ln.destination_project_id in projects
                    else (ln.destination_label or ""),
                    "days": 0.0,
                },
            )
            entry["days"] += lost
            proj_ids = {a.project.id for a in asg.get(ln.person_id, []) if a.covers(d)}
            for pid in proj_ids:
                per_project[pid] += lost / len(proj_ids)
    r = lambda v: round(v, 2)  # noqa: E731
    return {
        "from": frm,
        "to": to,
        "total_days": r(total),
        "per_person": [
            {"person_id": pid, "name": people[pid].name if pid in people else "", "days": r(v)}
            for pid, v in sorted(per_person.items(), key=lambda kv: -kv[1])
        ],
        "per_destination": [{**e, "days": r(e["days"])} for e in sorted(per_dest.values(), key=lambda e: -e["days"])],
        "per_project": [
            {"project_id": pid, "name": projects[pid].name if pid in projects else "", "days": r(v)}
            for pid, v in sorted(per_project.items(), key=lambda kv: -kv[1])
        ],
    }


@router.get("/loans", response_model=list[s.LoanOut])
def list_loans(
    person_id: Optional[int] = None,
    frm: Optional[date] = Query(None, alias="from"),
    to: Optional[date] = None,
    db: Session = Depends(get_db),
):
    q = select(m.Loan)
    if person_id is not None:
        q = q.where(m.Loan.person_id == person_id)
    if frm is not None:
        q = q.where(m.Loan.end_date >= frm)
    if to is not None:
        q = q.where(m.Loan.start_date <= to)
    return list(db.scalars(q.order_by(m.Loan.start_date, m.Loan.id)))


@router.post("/loans", response_model=s.LoanOut, status_code=201)
def create_loan(body: s.LoanCreate, db: Session = Depends(get_db)):
    ln = m.Loan(**body.model_dump())
    _validate(db, ln)
    db.add(ln)
    db.flush()
    reschedule(db)
    db.commit()
    return ln


@router.get("/loans/{loan_id}", response_model=s.LoanOut)
def get_loan(loan_id: int, db: Session = Depends(get_db)):
    return _loan(db, loan_id)


@router.patch("/loans/{loan_id}", response_model=s.LoanOut)
def update_loan(loan_id: int, body: s.LoanUpdate, db: Session = Depends(get_db)):
    ln = _loan(db, loan_id)
    data = body.model_dump(exclude_unset=True)
    for k, v in data.items():
        if v is None and k not in ("destination_project_id", "destination_label"):
            continue
        setattr(ln, k, v)
    try:
        _validate(db, ln)
    except APIError:
        db.rollback()
        raise
    db.flush()
    reschedule(db)
    db.commit()
    return ln


@router.delete("/loans/{loan_id}", status_code=204)
def delete_loan(loan_id: int, db: Session = Depends(get_db)):
    ln = _loan(db, loan_id)
    db.delete(ln)
    db.flush()
    reschedule(db)
    db.commit()
