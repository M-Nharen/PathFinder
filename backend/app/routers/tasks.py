from typing import Optional

from fastapi import APIRouter, Depends
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from .. import models as m
from .. import schemas as s
from ..auth import admin_for_writes
from ..db import get_db
from ..errors import APIError, bad_request, conflict, not_found
from ..services.rollup import project_progress
from ..services.scheduler import CycleError, SDep, project_cycle_check
from ..views import reschedule, task_out, today

router = APIRouter(tags=["tasks"], dependencies=[Depends(admin_for_writes)])


def _task(db: Session, task_id: int) -> m.Task:
    t = db.get(m.Task, task_id)
    if t is None:
        raise not_found("Task", task_id)
    return t


def _siblings(db: Session, project_id: int, parent_id: Optional[int], exclude: Optional[int] = None) -> list[m.Task]:
    q = select(m.Task).where(m.Task.project_id == project_id)
    q = q.where(m.Task.parent_id.is_(None) if parent_id is None else m.Task.parent_id == parent_id)
    rows = sorted(db.scalars(q), key=lambda t: (t.sort_order or 0, t.id))
    return [t for t in rows if t.id != exclude]


def _place(siblings: list[m.Task], task: m.Task, index: Optional[int]) -> None:
    index = len(siblings) if index is None else max(0, min(index, len(siblings)))
    ordered = siblings[:index] + [task] + siblings[index:]
    for i, t in enumerate(ordered):
        t.sort_order = i


def _renumber(siblings: list[m.Task]) -> None:
    for i, t in enumerate(siblings):
        t.sort_order = i


def _cycle_error(db: Session, e: CycleError) -> APIError:
    names = {t.id: t.name for t in db.scalars(select(m.Task).where(m.Task.id.in_(set(e.path))))}
    return conflict(
        "Dependency cycle: " + " → ".join(names.get(i, str(i)) for i in e.path),
        "cycle",
        cycle=e.path,
        cycle_names=[names.get(i, str(i)) for i in e.path],
    )


def _commit_project(db: Session, project_id: int) -> None:
    try:
        project_cycle_check(db, project_id)
    except CycleError as e:
        err = _cycle_error(db, e)
        db.rollback()
        raise err
    reschedule(db, [project_id])
    db.commit()


def _out(db: Session, task: m.Task) -> s.TaskOut:
    pp = project_progress(db, task.project_id, today())
    return task_out(pp.tree.by_id[task.id], pp)


def _check_person(db: Session, person_id: Optional[int]) -> None:
    if person_id is not None and db.get(m.Person, person_id) is None:
        raise bad_request(f"Person {person_id} not found", "invalid_assignee")


def _ancestors(db: Session, task: m.Task) -> list[int]:
    out = []
    cur = task
    seen = set()
    while cur.parent_id is not None and cur.parent_id not in seen:
        seen.add(cur.parent_id)
        out.append(cur.parent_id)
        cur = db.get(m.Task, cur.parent_id)
        if cur is None:
            break
    return out


@router.post("/tasks", response_model=s.TaskOut, status_code=201)
def create_task(body: s.TaskCreate, db: Session = Depends(get_db)):
    if db.get(m.Project, body.project_id) is None:
        raise bad_request(f"Project {body.project_id} not found", "invalid_project")
    if body.parent_id is not None:
        parent = db.get(m.Task, body.parent_id)
        if parent is None or parent.project_id != body.project_id:
            raise bad_request("Parent task must exist in the same project", "invalid_parent")
    _check_person(db, body.assignee_id)
    data = body.model_dump()
    sort_order = data.pop("sort_order")
    if data["is_milestone"]:
        data["duration_days"] = 0
    elif data["duration_days"] is None and not (data["pinned_start"] and data["pinned_end"]):
        data["duration_days"] = 1
    t = m.Task(**data)
    db.add(t)
    db.flush()
    _place(_siblings(db, t.project_id, t.parent_id, exclude=t.id), t, sort_order)
    _commit_project(db, t.project_id)
    return _out(db, t)


@router.get("/tasks/{task_id}", response_model=s.TaskOut)
def get_task(task_id: int, db: Session = Depends(get_db)):
    return _out(db, _task(db, task_id))


@router.patch("/tasks/{task_id}", response_model=s.TaskOut)
def update_task(task_id: int, body: s.TaskUpdate, db: Session = Depends(get_db)):
    t = _task(db, task_id)
    data = body.model_dump(exclude_unset=True)
    if "assignee_id" in data:
        _check_person(db, data["assignee_id"])
    for k in ("name", "allocation_pct", "is_milestone", "sequential_children", "status", "priority"):
        if k in data and data[k] is None:
            data.pop(k)
    sort_order = data.pop("sort_order", None)
    for k, v in data.items():
        setattr(t, k, v)
    if t.is_milestone:
        t.duration_days = 0
    if sort_order is not None:
        _place(_siblings(db, t.project_id, t.parent_id, exclude=t.id), t, sort_order)
    _commit_project(db, t.project_id)
    return _out(db, t)


@router.delete("/tasks/{task_id}", status_code=204)
def delete_task(task_id: int, db: Session = Depends(get_db)):
    t = _task(db, task_id)
    project_id, parent_id = t.project_id, t.parent_id
    db.delete(t)
    db.flush()
    db.expire_all()
    _renumber(_siblings(db, project_id, parent_id))
    reschedule(db, [project_id])
    db.commit()


@router.post("/tasks/{task_id}/move", response_model=s.TaskOut)
def move_task(task_id: int, body: s.TaskMove, db: Session = Depends(get_db)):
    t = _task(db, task_id)
    if body.parent_id is not None:
        parent = db.get(m.Task, body.parent_id)
        if parent is None or parent.project_id != t.project_id:
            raise bad_request("New parent must exist in the same project", "invalid_parent")
        if parent.id == t.id or t.id in _ancestors(db, parent):
            raise bad_request("Cannot move a task under itself or its descendants", "invalid_parent")
    old_parent = t.parent_id
    t.parent_id = body.parent_id
    db.flush()
    if old_parent != body.parent_id:
        _renumber(_siblings(db, t.project_id, old_parent, exclude=t.id))
    _place(_siblings(db, t.project_id, body.parent_id, exclude=t.id), t, body.sort_order)
    _commit_project(db, t.project_id)
    return _out(db, t)


@router.get("/tasks/{task_id}/progress-history", response_model=list[s.ProgressLogOut])
def progress_history(task_id: int, db: Session = Depends(get_db)):
    _task(db, task_id)
    return list(
        db.scalars(select(m.ProgressLog).where(m.ProgressLog.task_id == task_id).order_by(m.ProgressLog.week_start))
    )


@router.get("/tasks/{task_id}/dependencies", response_model=list[s.DependencyOut])
def task_dependencies(task_id: int, db: Session = Depends(get_db)):
    _task(db, task_id)
    q = select(m.Dependency).where(
        (m.Dependency.predecessor_id == task_id) | (m.Dependency.successor_id == task_id)
    )
    return list(db.scalars(q.order_by(m.Dependency.id)))


# ------------------------------------------------------------ dependencies
@router.post("/dependencies", response_model=s.DependencyOut, status_code=201)
def create_dependency(body: s.DependencyCreate, db: Session = Depends(get_db)):
    pred = _task(db, body.predecessor_id)
    succ = _task(db, body.successor_id)
    if pred.id == succ.id:
        raise bad_request("A task cannot depend on itself", "invalid_dependency")
    if pred.project_id != succ.project_id:
        raise bad_request("Dependencies must be within the same project", "cross_project")
    if pred.id in _ancestors(db, succ) or succ.id in _ancestors(db, pred):
        raise bad_request("A task cannot depend on its own ancestor or descendant", "invalid_dependency")
    exists = db.scalar(
        select(func.count()).select_from(m.Dependency).where(
            (m.Dependency.predecessor_id == pred.id) & (m.Dependency.successor_id == succ.id)
        )
    )
    if exists:
        raise conflict("Dependency already exists between these tasks", "duplicate")
    try:
        project_cycle_check(db, pred.project_id, SDep(pred.id, succ.id, body.type, body.lag_days))
    except CycleError as e:
        raise _cycle_error(db, e)
    dep = m.Dependency(**body.model_dump())
    db.add(dep)
    db.flush()
    reschedule(db, [pred.project_id])
    db.commit()
    return dep


@router.delete("/dependencies/{dep_id}", status_code=204)
def delete_dependency(dep_id: int, db: Session = Depends(get_db)):
    dep = db.get(m.Dependency, dep_id)
    if dep is None:
        raise not_found("Dependency", dep_id)
    succ = db.get(m.Task, dep.successor_id)
    db.delete(dep)
    db.flush()
    if succ is not None:
        reschedule(db, [succ.project_id])
    db.commit()
