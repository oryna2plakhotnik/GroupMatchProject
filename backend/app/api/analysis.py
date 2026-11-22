from fastapi import APIRouter, Depends, Response
from sqlalchemy.orm import Session

from app.api.common import ERROR_RESPONSES, SessionHeader, envelope
from app.db.session import get_db
from app.schemas.analysis import AnalysisDTO
from app.schemas.common import Envelope
from app.services import analysis

router = APIRouter(responses=ERROR_RESPONSES)


@router.get(
    "/analysis",
    response_model=Envelope[AnalysisDTO | None],
    summary="Поточний запис аналізу (null — до першого запуску)",
)
def get_analysis(response: Response, x_session_id: SessionHeader = None, db: Session = Depends(get_db)):
    data, meta = analysis.get_analysis(db, x_session_id)
    return envelope(response, data, meta)
