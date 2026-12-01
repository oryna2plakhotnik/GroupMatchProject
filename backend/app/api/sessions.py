from fastapi import APIRouter, Depends, Response
from sqlalchemy.orm import Session

from app.api.common import ERROR_RESPONSES, IfMatchHeader, SessionHeader, envelope
from app.db.session import get_db
from app.schemas.common import Envelope
from app.schemas.confirmation import InputConfirmedDTO, InputConfirmIn
from app.schemas.input import InputDTO
from app.schemas.session import (
    SessionCreatedDTO,
    SessionCreateIn,
    SessionPatchedDTO,
    SessionPatchIn,
    SessionStateDTO,
)
from app.services import confirmation, sessions

router = APIRouter(responses=ERROR_RESPONSES)


@router.post("/sessions", status_code=201, response_model=Envelope[SessionCreatedDTO], summary="Створення сесії")
def create_session(body: SessionCreateIn, response: Response, db: Session = Depends(get_db)):
    data, meta = sessions.create_session(db, body)
    return envelope(response, data, meta)


@router.get("/session", response_model=Envelope[SessionStateDTO], summary="Відновлення роботи")
def get_session(response: Response, x_session_id: SessionHeader = None, db: Session = Depends(get_db)):
    data, meta = sessions.get_session_state(db, x_session_id)
    return envelope(response, data, meta)


@router.patch("/session", response_model=Envelope[SessionPatchedDTO], summary="Зміна кількості тижнів")
def patch_session(
    body: SessionPatchIn,
    response: Response,
    x_session_id: SessionHeader = None,
    if_match: IfMatchHeader = None,
    db: Session = Depends(get_db),
):
    data, meta = sessions.patch_session(db, x_session_id, if_match, body)
    return envelope(response, data, meta)


@router.get("/input", response_model=Envelope[InputDTO], summary="Ефективний вхід сесії")
def get_input(response: Response, x_session_id: SessionHeader = None, db: Session = Depends(get_db)):
    data, meta = sessions.get_input(db, x_session_id)
    return envelope(response, data, meta)


@router.post("/input/confirm", response_model=Envelope[InputConfirmedDTO], summary="Підтвердження переліку дисциплін")
def confirm_plan_list(
    body: InputConfirmIn,
    response: Response,
    x_session_id: SessionHeader = None,
    if_match: IfMatchHeader = None,
    db: Session = Depends(get_db),
):
    data, meta = confirmation.confirm_plan_list(db, x_session_id, if_match, body)
    return envelope(response, data, meta)
