from fastapi import APIRouter, Depends, Query, Response
from sqlalchemy.orm import Session

from app.api.common import ERROR_RESPONSES, IfMatchHeader, SessionHeader, envelope
from app.db.session import get_db
from app.schemas.common import Envelope, MutationDTO
from app.schemas.confirmation import GroupConfirmationIn
from app.schemas.corrections import GroupPatchIn
from app.services import confirmation, corrections

router = APIRouter(responses=ERROR_RESPONSES)


@router.patch(
    "/groups/{group_id}",
    response_model=Envelope[MutationDTO],
    summary="Виправлення назви ручної групи",
)
def patch_group(
    group_id: str,
    body: GroupPatchIn,
    response: Response,
    x_session_id: SessionHeader = None,
    if_match: IfMatchHeader = None,
    db: Session = Depends(get_db),
):
    data, meta = corrections.patch_group(db, x_session_id, if_match, group_id, body)
    return envelope(response, data, meta)


@router.delete(
    "/groups/{group_id}",
    response_model=Envelope[MutationDTO],
    summary="Видалення помилково доданої ручної групи (reason=PARSING_ERROR, confirm=true)",
)
def delete_group(
    group_id: str,
    response: Response,
    reason: str | None = Query(default=None),
    confirm: bool = Query(default=False),
    x_session_id: SessionHeader = None,
    if_match: IfMatchHeader = None,
    db: Session = Depends(get_db),
):
    data, meta = corrections.delete_group(db, x_session_id, if_match, group_id, reason, confirm)
    return envelope(response, data, meta)


@router.put(
    "/groups/{group_id}/confirmation",
    response_model=Envelope[MutationDTO],
    summary="Підтвердження складу занять групи",
)
def set_group_confirmation(
    group_id: str,
    body: GroupConfirmationIn,
    response: Response,
    x_session_id: SessionHeader = None,
    if_match: IfMatchHeader = None,
    db: Session = Depends(get_db),
):
    data, meta = confirmation.set_group_confirmation(db, x_session_id, if_match, group_id, body)
    return envelope(response, data, meta)
