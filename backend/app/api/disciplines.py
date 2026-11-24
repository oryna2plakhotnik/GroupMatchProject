from fastapi import APIRouter, Depends, Response
from sqlalchemy.orm import Session

from app.api.common import ERROR_RESPONSES, IfMatchHeader, SessionHeader, envelope
from app.db.session import get_db
from app.schemas.common import Envelope, MutationDTO
from app.schemas.manual import GroupCreatedDTO, GroupCreateIn, LessonCreatedDTO, LessonCreateIn, MappingIn
from app.services import manual, mapping

router = APIRouter(responses=ERROR_RESPONSES)


@router.post(
    "/disciplines/{discipline_id}/groups",
    status_code=201,
    response_model=Envelope[GroupCreatedDTO],
    summary="Ручне додавання групи",
)
def add_group(
    discipline_id: str,
    body: GroupCreateIn,
    response: Response,
    x_session_id: SessionHeader = None,
    if_match: IfMatchHeader = None,
    db: Session = Depends(get_db),
):
    data, meta = manual.add_group(db, x_session_id, if_match, discipline_id, body)
    return envelope(response, data, meta)


@router.post(
    "/disciplines/{discipline_id}/lessons",
    status_code=201,
    response_model=Envelope[LessonCreatedDTO],
    summary="Ручне додавання заняття",
)
def add_lesson(
    discipline_id: str,
    body: LessonCreateIn,
    response: Response,
    x_session_id: SessionHeader = None,
    if_match: IfMatchHeader = None,
    db: Session = Depends(get_db),
):
    data, meta = manual.add_lesson(db, x_session_id, if_match, discipline_id, body)
    return envelope(response, data, meta)


@router.put(
    "/disciplines/{discipline_id}/mapping",
    response_model=Envelope[MutationDTO],
    summary="Підтвердження зіставлення курсів розкладу з дисципліною",
)
def confirm_mapping(
    discipline_id: str,
    body: MappingIn,
    response: Response,
    x_session_id: SessionHeader = None,
    if_match: IfMatchHeader = None,
    db: Session = Depends(get_db),
):
    data, meta = mapping.confirm_mapping(db, x_session_id, if_match, discipline_id, body)
    return envelope(response, data, meta)
