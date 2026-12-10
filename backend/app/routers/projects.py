from datetime import timedelta

from fastapi import APIRouter, Depends
from sqlalchemy import select
from sqlalchemy.orm import Session

from .. import models as m
from .. import schemas as s
from ..auth import admin_for_writes
from ..db import get_db
from ..errors import not_found
from ..services.calendar import Calendar
from ..services.rollup import project_progress
from ..views import project_out, reschedule, task_outs, today

router = APIRouter(tags=["projects"], dependencies=[Depends(admin_for_writes)])


def _get(db: Session, project_id: int) -> m.Project:
    p = db.get(m.Project, project_id)
    if p is None:
        raise not_found("Project", project_id)
    return p


@router.get("/projects", response_model=list[s.ProjectOut])
def list_projects(db: Session = Depends(get_db)):
    cal = Calendar.load(db)
    return [project_out(db, p, cal) for p in db.scalars(select(m.Project).order_by(m.Project.id))]


@router.post("/projects", response_model=s.ProjectOut, status_code=201)
def create_project(body: s.ProjectCreate, db: Session = Depends(get_db)):
    data = body.model_dump()
    data["start_date"] = data["start_date"] or today()
    if not data["code"]:
        data["code"] = "".join(w[0] for w in body.name.split()[:3]).upper() or "P"
    p = m.Project(**data)
    db.add(p)
    db.commit()
    return project_out(db, p, Calendar.load(db))


@router.get("/projects/{project_id}", response_model=s.ProjectOut)
def get_project(project_id: int, db: Session = Depends(get_db)):
    return project_out(db, _get(db, project_id), Calendar.load(db))


@router.patch("/projects/{project_id}", response_model=s.ProjectOut)
def update_project(project_id: int, body: s.ProjectUpdate, db: Session = Depends(get_db)):
    p = _get(db, project_id)
    for k, v in body.model_dump(exclude_unset=True).items():
        if k == "start_date" and v is None:
            continue
        setattr(p, k, v)
    reschedule(db, [p.id])
    db.commit()
    return project_out(db, p, Calendar.load(db))


@router.delete("/projects/{project_id}", status_code=204)
def delete_project(project_id: int, db: Session = Depends(get_db)):
    p = _get(db, project_id)
    db.delete(p)
    db.commit()


@router.get("/projects/{project_id}/tasks", response_model=list[s.TaskOut])
def project_tasks(project_id: int, db: Session = Depends(get_db)):
    _get(db, project_id)
    return task_outs(project_progress(db, project_id, today()))


@router.get("/projects/{project_id}/gantt", response_model=s.GanttOut)
def project_gantt(project_id: int, db: Session = Depends(get_db)):
    p = _get(db, project_id)
    pp = project_progress(db, project_id, today())
    tasks = task_outs(pp)
    ids = set(pp.tree.by_id)
    deps = [
        s.DependencyOut.model_validate(d)
        for d in db.scalars(select(m.Dependency).where(m.Dependency.successor_id.in_(ids)).order_by(m.Dependency.id))
        if d.predecessor_id in ids
    ] if ids else []
    start = pp.start or p.start_date
    end = pp.end or p.target_end_date or start
    if p.target_end_date and p.target_end_date > end:
        end = p.target_end_date
    hol = [
        s.HolidayOut.model_validate(h)
        for h in db.scalars(
            select(m.Holiday)
            .where(m.Holiday.date >= start - timedelta(days=31), m.Holiday.date <= end + timedelta(days=31))
            .order_by(m.Holiday.date)
        )
    ]
    return s.GanttOut(
        tasks=tasks,
        dependencies=deps,
        range=s.GanttRange(start=start, end=end),
        critical_ids=[t.id for t in tasks if t.is_critical],
        holidays=hol,
    )


@router.post("/projects/{project_id}/reschedule", response_model=list[s.TaskOut])
def project_reschedule(project_id: int, db: Session = Depends(get_db)):
    _get(db, project_id)
    reschedule(db, [project_id])
    db.commit()
    return task_outs(project_progress(db, project_id, today()))
