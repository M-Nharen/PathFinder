import re

from fastapi import APIRouter, Depends
from fastapi.responses import Response
from sqlalchemy.orm import Session

from .. import models as m
from ..auth import admin_for_writes
from ..db import get_db
from ..errors import not_found
from ..services.reports import portfolio, project_report, project_xlsx
from ..views import today

router = APIRouter(prefix="/reports", tags=["reports"], dependencies=[Depends(admin_for_writes)])


def _project(db: Session, project_id: int) -> m.Project:
    p = db.get(m.Project, project_id)
    if p is None:
        raise not_found("Project", project_id)
    return p


@router.get("/portfolio")
def report_portfolio(db: Session = Depends(get_db)):
    return portfolio(db, today())


@router.get("/project/{project_id}")
def report_project(project_id: int, db: Session = Depends(get_db)):
    return project_report(db, _project(db, project_id), today())


@router.get("/project/{project_id}/export.xlsx")
def report_project_xlsx(project_id: int, db: Session = Depends(get_db)):
    p = _project(db, project_id)
    data = project_xlsx(db, p, today())
    slug = re.sub(r"[^A-Za-z0-9_-]+", "-", p.code or p.name).strip("-") or "project"
    return Response(
        content=data,
        media_type="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        headers={"Content-Disposition": f'attachment; filename="pathfinder-{slug}-{today().isoformat()}.xlsx"'},
    )
