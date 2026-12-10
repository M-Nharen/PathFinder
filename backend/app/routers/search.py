from fastapi import APIRouter, Depends
from sqlalchemy import or_, select
from sqlalchemy.orm import Session

from .. import models as m
from ..db import get_db

router = APIRouter(tags=["search"])

LIMIT = 20


@router.get("/search")
def search(q: str = "", db: Session = Depends(get_db)):
    q = (q or "").strip()
    if not q:
        return {"projects": [], "tasks": [], "people": []}
    like = f"%{q}%"
    projects = db.scalars(
        select(m.Project).where(or_(m.Project.name.ilike(like), m.Project.code.ilike(like))).limit(LIMIT)
    ).all()
    tasks = db.execute(
        select(m.Task, m.Project)
        .join(m.Project, m.Project.id == m.Task.project_id)
        .where(or_(m.Task.name.ilike(like), m.Task.description.ilike(like)))
        .order_by(m.Task.project_id, m.Task.id)
        .limit(LIMIT)
    ).all()
    people = db.scalars(
        select(m.Person)
        .where(or_(m.Person.name.ilike(like), m.Person.employee_no.ilike(like), m.Person.email.ilike(like)))
        .limit(LIMIT)
    ).all()
    return {
        "projects": [
            {"id": p.id, "name": p.name, "code": p.code, "color": p.color, "status": p.status} for p in projects
        ],
        "tasks": [
            {
                "id": t.id,
                "name": t.name,
                "project_id": p.id,
                "project_name": p.name,
                "project_code": p.code,
                "status": t.status,
            }
            for t, p in tasks
        ],
        "people": [
            {
                "id": p.id,
                "name": p.name,
                "employee_no": p.employee_no,
                "avatar_initials": p.avatar_initials,
                "color": p.color,
            }
            for p in people
        ],
    }
