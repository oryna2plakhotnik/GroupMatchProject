from fastapi import APIRouter, Depends, Response
from sqlalchemy.orm import Session

from app.api.common import ERROR_RESPONSES, IfMatchHeader, SessionHeader, envelope
from app.db.session import get_db
from app.schemas.common import Envelope, MutationDTO
from app.schemas.confirmation import GroupConfirmationIn
from app.services import confirmation

router = APIRouter(responses=ERROR_RESPONSES)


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
