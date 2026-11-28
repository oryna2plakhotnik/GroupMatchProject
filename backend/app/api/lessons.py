from fastapi import APIRouter, Depends, Query, Response
from sqlalchemy.orm import Session

from app.api.common import ERROR_RESPONSES, IfMatchHeader, SessionHeader, envelope
from app.db.session import get_db
from app.schemas.common import Envelope, MutationDTO
from app.schemas.corrections import LessonPatchIn
from app.services import corrections

router = APIRouter(responses=ERROR_RESPONSES)


@router.patch(
    "/lessons/{lesson_id}",
    response_model=Envelope[MutationDTO],
    summary="Виправлення ручного заняття",
)
def patch_lesson(
    lesson_id: str,
    body: LessonPatchIn,
    response: Response,
    x_session_id: SessionHeader = None,
    if_match: IfMatchHeader = None,
    db: Session = Depends(get_db),
):
    data, meta = corrections.patch_lesson(db, x_session_id, if_match, lesson_id, body)
    return envelope(response, data, meta)


@router.delete(
    "/lessons/{lesson_id}",
    response_model=Envelope[MutationDTO],
    summary="Видалення помилково доданого ручного заняття (reason=PARSING_ERROR, confirm=true)",
)
def delete_lesson(
    lesson_id: str,
    response: Response,
    reason: str | None = Query(default=None),
    confirm: bool = Query(default=False),
    x_session_id: SessionHeader = None,
    if_match: IfMatchHeader = None,
    db: Session = Depends(get_db),
):
    data, meta = corrections.delete_lesson(db, x_session_id, if_match, lesson_id, reason, confirm)
    return envelope(response, data, meta)
