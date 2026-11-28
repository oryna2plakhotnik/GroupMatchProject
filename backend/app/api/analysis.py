from fastapi import APIRouter, Depends, Response
from sqlalchemy.orm import Session

from app.api.common import ERROR_RESPONSES, IfMatchHeader, SessionHeader, envelope
from app.db.session import get_db
from app.schemas.analysis import AnalysisDTO, AnalysisStartIn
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


@router.post(
    "/analysis",
    response_model=Envelope[AnalysisDTO],
    summary="Запуск аналізу (синхронно, у межах запиту)",
)
def start_analysis(
    body: AnalysisStartIn,
    response: Response,
    x_session_id: SessionHeader = None,
    if_match: IfMatchHeader = None,
    db: Session = Depends(get_db),
):
    # Звичайна `def`: FastAPI виконує її в пулі потоків, а не в event loop (ADR-0008).
    data, meta = analysis.start_analysis(db, x_session_id, if_match, body)
    return envelope(response, data, meta)
