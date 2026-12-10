import os
from pathlib import Path
from typing import Any

from fastapi import APIRouter, Body, Depends, File, UploadFile
from fastapi.responses import FileResponse
from starlette.background import BackgroundTask
from sqlalchemy import select
from sqlalchemy.orm import Session

from .. import db as dbmod
from .. import models as m
from ..auth import admin_for_writes, require_admin
from ..db import get_db
from ..errors import APIError, bad_request
from ..views import today

router = APIRouter(prefix="/settings", tags=["settings"], dependencies=[Depends(admin_for_writes)])

DEFAULT_SETTINGS: dict[str, Any] = {
    "accent_override": None,
    "density": "comfortable",
    "font_scale": 100,
    "reduce_motion": False,
    "theme_default": "midnight",
    "week_start": 1,  # UI convention (date-fns weekStartsOn): 0 = Sunday, 1 = Monday
    "default_weekly_off": [5, 6],  # Mon=0; used for people without a calendar group and unassigned tasks
    "date_format": "yyyy-MM-dd",
    "hours_per_day": 8,
    "company_name": "PathFinder",
    "company_logo": None,
}

SQLITE_MAGIC = b"SQLite format 3\x00"


def read_settings(db: Session) -> dict[str, Any]:
    out = dict(DEFAULT_SETTINGS)
    for row in db.scalars(select(m.Setting)):
        if not row.key.startswith("_"):
            out[row.key] = row.value
    return out


@router.get("")
def get_settings(db: Session = Depends(get_db)):
    return read_settings(db)


@router.put("")
def put_settings(body: dict[str, Any] = Body(...), db: Session = Depends(get_db)):
    for key, value in body.items():
        if not isinstance(key, str) or not key or key.startswith("_") or len(key) > 100:
            raise bad_request(f"Invalid setting key {key!r}", "invalid_setting")
        row = db.scalars(select(m.Setting).where(m.Setting.key == key)).first()
        if row is None:
            db.add(m.Setting(key=key, value=value))
        else:
            row.value = value
    db.commit()
    if "default_weekly_off" in body:
        from ..views import reschedule

        reschedule(db)
        db.commit()
    return read_settings(db)


def _db_file() -> Path:
    url = str(dbmod.engine.url) if dbmod.engine is not None else dbmod.default_url()
    if not url.startswith("sqlite:///") or ":memory:" in url or url == "sqlite://":
        raise APIError(400, "Backup is only available for file-based SQLite databases", "unsupported")
    return Path(url[len("sqlite:///"):])


@router.get("/backup", dependencies=[Depends(require_admin)])
def download_backup(db: Session = Depends(get_db)):
    """Consistent copy of the SQLite DB (admin only — contains the password hash)."""
    import sqlite3
    import tempfile

    path = _db_file()
    fd, tmp_name = tempfile.mkstemp(suffix=".db")
    os.close(fd)
    src = sqlite3.connect(str(path))
    dst = sqlite3.connect(tmp_name)
    with dst:
        src.backup(dst)
    src.close()
    dst.close()
    return FileResponse(tmp_name, filename=f"pathfinder-backup-{today().isoformat()}.db",
                        media_type="application/x-sqlite3",
                        background=BackgroundTask(lambda: os.path.exists(tmp_name) and os.remove(tmp_name)))


@router.post("/restore")
async def restore_backup(file: UploadFile = File(...), db: Session = Depends(get_db)):
    data = await file.read()
    if not data.startswith(SQLITE_MAGIC):
        raise bad_request("Not a SQLite database file", "invalid_file")
    path = _db_file()
    tmp = path.with_suffix(".restore-tmp")
    tmp.write_bytes(data)
    import sqlite3

    try:
        con = sqlite3.connect(str(tmp))
        tables = {r[0] for r in con.execute("select name from sqlite_master where type='table'")}
        con.close()
    except sqlite3.DatabaseError:
        tmp.unlink(missing_ok=True)
        raise bad_request("Corrupt SQLite database", "invalid_file")
    if not {"projects", "tasks", "people"} <= tables:
        tmp.unlink(missing_ok=True)
        raise bad_request("File is not a PathFinder backup", "invalid_file")
    db.close()
    if dbmod.engine is not None:
        dbmod.engine.dispose()
    path.with_suffix(".pre-restore.db").write_bytes(path.read_bytes()) if path.exists() else None
    tmp.replace(path)
    dbmod.init_engine(f"sqlite:///{path}")
    dbmod.create_all()
    return {"ok": True}


@router.post("/reset-demo")
def reset_demo(db: Session = Depends(get_db)):
    """Wipe all planning data and load the demo seed (keeps admin password & settings)."""
    from ..seed import seed_demo

    seed_demo(db, reset=True)
    return {"ok": True}
