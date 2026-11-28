"""Сесії: створення, стан і вхід (api.md §2, §6 GET /input; ADR-0005)."""

import uuid

from sqlalchemy.orm import Session

from app.db.models import SessionRow
from app.domain.period import standard_week_count
from app.repositories.sessions import add_session
from app.schemas.common import Meta
from app.schemas.input import InputDTO
from app.schemas.session import PeriodDTO, SessionCreatedDTO, SessionCreateIn, SessionStateDTO
from app.schemas.workspace import WorkspaceChanges
from app.services import analysis
from app.services.access import SESSION_TTL, meta, now, run_read
from app.services.input import input_dto, load_input, session_state_dto


def create_session(db: Session, body: SessionCreateIn) -> tuple[SessionCreatedDTO, Meta]:
    week_count = body.week_count if body.week_count is not None else standard_week_count(body.semester)
    moment = now()
    row = SessionRow(
        id=uuid.uuid4(),
        semester=body.semester,
        week_count=week_count,
        input_revision=0,
        created_at=moment,
        last_activity_at=moment,
        expires_at=moment + SESSION_TTL,
    )
    with db.begin():
        add_session(db, row, WorkspaceChanges().model_dump(by_alias=True))
    period = PeriodDTO(semester=body.semester, week_count=week_count, effective_week_count=week_count)
    return SessionCreatedDTO(session_id=str(row.id), period=period), meta(row)


def get_session_state(db: Session, raw_session_id: str | None) -> tuple[SessionStateDTO, Meta]:
    return run_read(
        db, raw_session_id, lambda row: session_state_dto(row, load_input(db, row), analysis.analysis_state(db, row))
    )


def get_input(db: Session, raw_session_id: str | None) -> tuple[InputDTO, Meta]:
    return run_read(db, raw_session_id, lambda row: input_dto(row, load_input(db, row)))
