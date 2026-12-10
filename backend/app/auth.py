"""Single-admin auth: bcrypt hash + signed HTTP-only cookie (itsdangerous).

Reads are public; mutations require the admin cookie (401 otherwise).
"""
from __future__ import annotations

import hashlib
import secrets
from typing import Optional

import bcrypt
from fastapi import Depends, Request, Response
from itsdangerous import BadSignature, SignatureExpired, URLSafeTimedSerializer
from sqlalchemy import select
from sqlalchemy.orm import Session

from . import models as m
from .db import get_db
from .errors import APIError

COOKIE_NAME = "pf_session"
REMEMBER_SECONDS = 30 * 24 * 3600
SESSION_SECONDS = 12 * 3600  # non-"remember me" token lifetime
SECRET_SETTING_KEY = "_secret_key"
SAFE_METHODS = {"GET", "HEAD", "OPTIONS"}


def hash_password(password: str) -> str:
    return bcrypt.hashpw(password.encode("utf-8")[:72], bcrypt.gensalt()).decode("ascii")


def verify_password(password: str, password_hash: str) -> bool:
    try:
        return bcrypt.checkpw(password.encode("utf-8")[:72], password_hash.encode("ascii"))
    except (ValueError, TypeError):
        return False


def get_credential(db: Session) -> Optional[m.AdminCredential]:
    return db.scalars(select(m.AdminCredential).order_by(m.AdminCredential.id).limit(1)).first()


def set_admin_password(db: Session, password: str) -> m.AdminCredential:
    cred = get_credential(db)
    if cred is None:
        cred = m.AdminCredential(password_hash=hash_password(password))
        db.add(cred)
    else:
        cred.password_hash = hash_password(password)
    db.commit()
    return cred


def _secret(db: Session) -> str:
    row = db.scalars(select(m.Setting).where(m.Setting.key == SECRET_SETTING_KEY)).first()
    if row is None:
        row = m.Setting(key=SECRET_SETTING_KEY, value=secrets.token_urlsafe(48))
        db.add(row)
        db.commit()
    return str(row.value)


def _serializer(db: Session) -> URLSafeTimedSerializer:
    return URLSafeTimedSerializer(_secret(db), salt="pathfinder-admin")


def _pwd_fingerprint(cred: m.AdminCredential) -> str:
    # changing the password invalidates every existing session
    return hashlib.sha256(cred.password_hash.encode()).hexdigest()[:16]


def issue_cookie(db: Session, response: Response, remember: bool) -> None:
    cred = get_credential(db)
    assert cred is not None
    token = _serializer(db).dumps({"a": 1, "p": _pwd_fingerprint(cred), "r": bool(remember)})
    response.set_cookie(
        COOKIE_NAME,
        token,
        max_age=REMEMBER_SECONDS if remember else None,
        httponly=True,
        samesite="lax",
        path="/",
    )


def clear_cookie(response: Response) -> None:
    response.delete_cookie(COOKIE_NAME, path="/")


def is_admin(request: Request, db: Session) -> bool:
    token = request.cookies.get(COOKIE_NAME)
    if not token:
        return False
    cred = get_credential(db)
    if cred is None:
        return False
    try:
        data = _serializer(db).loads(token, max_age=REMEMBER_SECONDS)
    except (BadSignature, SignatureExpired):
        return False
    if not isinstance(data, dict) or data.get("p") != _pwd_fingerprint(cred):
        return False
    if not data.get("r"):
        try:
            _serializer(db).loads(token, max_age=SESSION_SECONDS)
        except (BadSignature, SignatureExpired):
            return False
    return True


def require_admin(request: Request, db: Session = Depends(get_db)) -> None:
    if not is_admin(request, db):
        raise APIError(401, "Admin login required", "unauthorized")


def admin_for_writes(request: Request, db: Session = Depends(get_db)) -> None:
    """Router-level dependency: reads open, mutations admin-only."""
    if request.method.upper() in SAFE_METHODS:
        return
    require_admin(request, db)
