from fastapi import APIRouter, Depends, Response
from sqlalchemy.orm import Session

from app.api.common import ERROR_RESPONSES, SessionHeader, envelope
from app.db.session import get_db
from app.schemas.common import Envelope
from app.schemas.input import InputDTO
from app.schemas.session import SessionCreatedDTO, SessionCreateIn, SessionStateDTO
from app.services import sessions

router = APIRouter(responses=ERROR_RESPONSES)


@router.post("/sessions", status_code=201, response_model=Envelope[SessionCreatedDTO], summary="Створення сесії")
def create_session(body: SessionCreateIn, response: Response, db: Session = Depends(get_db)):
    data, meta = sessions.create_session(db, body)
    return envelope(response, data, meta)


@router.get("/session", response_model=Envelope[SessionStateDTO], summary="Відновлення роботи")
def get_session(response: Response, x_session_id: SessionHeader = None, db: Session = Depends(get_db)):
    data, meta = sessions.get_session_state(db, x_session_id)
    return envelope(response, data, meta)


@router.get("/input", response_model=Envelope[InputDTO], summary="Ефективний вхід сесії")
def get_input(response: Response, x_session_id: SessionHeader = None, db: Session = Depends(get_db)):
    data, meta = sessions.get_input(db, x_session_id)
    return envelope(response, data, meta)
