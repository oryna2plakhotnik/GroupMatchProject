"""Поточний запис аналізу (api.md §7 GET /analysis; ADR-0005).

У 3.1 запуску ще немає, тож рядка analysis_results не буває: `data = null` — це стан «до першого запуску»,
а не заглушка. Читання запису, сплив lease і POST /analysis додає частина 3.6.
"""

from sqlalchemy.orm import Session

from app.db.models import SessionRow
from app.schemas.analysis import AnalysisDTO
from app.schemas.common import Meta
from app.services.access import run_read


def _current_analysis(_: SessionRow) -> AnalysisDTO | None:
    return None


def get_analysis(db: Session, raw_session_id: str | None) -> tuple[AnalysisDTO | None, Meta]:
    return run_read(db, raw_session_id, _current_analysis)
