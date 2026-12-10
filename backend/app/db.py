"""Database engine / session handling (SQLite via SQLAlchemy 2.0)."""
from __future__ import annotations

import os
from pathlib import Path
from typing import Iterator

from sqlalchemy import create_engine, event
from sqlalchemy.engine import Engine
from sqlalchemy.orm import DeclarativeBase, Session, sessionmaker
from sqlalchemy.pool import StaticPool

REPO_ROOT = Path(__file__).resolve().parents[2]
DATA_DIR = Path(os.environ.get("PATHFINDER_DATA_DIR", REPO_ROOT / "data"))
DEFAULT_DB_PATH = DATA_DIR / "pathfinder.db"


class Base(DeclarativeBase):
    pass


def _make_engine(url: str) -> Engine:
    kwargs: dict = {}
    if url.startswith("sqlite"):
        kwargs["connect_args"] = {"check_same_thread": False}
        if url in ("sqlite://", "sqlite:///:memory:"):
            kwargs["poolclass"] = StaticPool
    eng = create_engine(url, **kwargs)
    if url.startswith("sqlite"):

        @event.listens_for(eng, "connect")
        def _fk_on(dbapi_conn, _record):  # pragma: no cover - trivial
            cur = dbapi_conn.cursor()
            cur.execute("PRAGMA foreign_keys=ON")
            cur.close()

    return eng


def default_url() -> str:
    url = os.environ.get("PATHFINDER_DB_URL")
    if url:
        return url
    return f"sqlite:///{DEFAULT_DB_PATH}"


engine: Engine | None = None
SessionLocal: sessionmaker | None = None


def init_engine(url: str | None = None) -> Engine:
    """(Re)initialise the global engine. Creates the data dir for file DBs."""
    global engine, SessionLocal
    url = url or default_url()
    if url.startswith("sqlite:///") and ":memory:" not in url:
        Path(url[len("sqlite:///"):]).parent.mkdir(parents=True, exist_ok=True)
    if engine is not None:
        engine.dispose()
    engine = _make_engine(url)
    SessionLocal = sessionmaker(bind=engine, autoflush=False, expire_on_commit=False)
    return engine


def create_all() -> None:
    from . import models  # noqa: F401  (register models)

    if engine is None:
        init_engine()
    Base.metadata.create_all(engine)


def get_session() -> Session:
    if SessionLocal is None:
        init_engine()
    return SessionLocal()


def get_db() -> Iterator[Session]:
    db = get_session()
    try:
        yield db
    finally:
        db.close()
