from fastapi import APIRouter, Depends, Request, Response
from sqlalchemy.orm import Session

from .. import schemas as s
from ..auth import clear_cookie, get_credential, is_admin, issue_cookie, require_admin, set_admin_password, verify_password
from ..db import get_db
from ..errors import APIError

router = APIRouter(prefix="/auth", tags=["auth"])


@router.post("/login", response_model=s.MeOut)
def login(body: s.LoginIn, response: Response, db: Session = Depends(get_db)):
    cred = get_credential(db)
    if cred is None:
        raise APIError(409, "No admin password set; run `python run.py` to set one", "no_admin")
    if not verify_password(body.password, cred.password_hash):
        raise APIError(401, "Wrong password", "invalid_password")
    issue_cookie(db, response, body.remember)
    return s.MeOut(is_admin=True)


@router.post("/logout", response_model=s.MeOut)
def logout(response: Response):
    clear_cookie(response)
    return s.MeOut(is_admin=False)


@router.get("/me", response_model=s.MeOut)
def me(request: Request, db: Session = Depends(get_db)):
    return s.MeOut(is_admin=is_admin(request, db))


@router.post("/change-password", response_model=s.MeOut, dependencies=[Depends(require_admin)])
def change_password(body: s.ChangePasswordIn, response: Response, db: Session = Depends(get_db)):
    cred = get_credential(db)
    if cred is None or not verify_password(body.old, cred.password_hash):
        raise APIError(400, "Current password is incorrect", "invalid_password")
    set_admin_password(db, body.new)
    issue_cookie(db, response, remember=True)
    return s.MeOut(is_admin=True)
