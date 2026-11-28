"""Доступ до таблиці analysis_results (data-model.md §5; ADR-0010). Бізнес-правил немає."""

import uuid
from datetime import datetime
from typing import Any

from sqlalchemy import func, select, update
from sqlalchemy.engine import CursorResult
from sqlalchemy.orm import Session

from app.db.models import AnalysisResultRow

# Обчислювані поля запису: очищаються на «Початку» запуску та при скиданні через зміну входу.
_COMPUTED_DEFAULTS: dict[str, Any] = {
    "coverage": None,
    "outcome": "UNDETERMINED",
    "classification_complete": False,
    "payload": None,
    "error": None,
    "calculated_at": None,
}


def db_now(db: Session) -> datetime:
    """Час БД: lease порівнюється з єдиним годинником, незалежно від годинника процесу."""
    return db.execute(select(func.clock_timestamp())).scalar_one()


def get_result(db: Session, session_id: uuid.UUID, *, for_update: bool = False) -> AnalysisResultRow | None:
    stmt = select(AnalysisResultRow).where(AnalysisResultRow.session_id == session_id)
    if for_update:
        # populate_existing: інакше блокувальне читання повертало б застарілий стан з identity map.
        stmt = stmt.with_for_update().execution_options(populate_existing=True)
    return db.execute(stmt).scalar_one_or_none()


def start_run(
    db: Session,
    session_id: uuid.UUID,
    existing: AnalysisResultRow | None,
    *,
    input_revision: int,
    run_id: uuid.UUID,
    lease_until: datetime,
) -> AnalysisResultRow:
    """RUNNING з новим run_id і lease; попередні обчислені поля очищаються (id запису зберігається)."""
    row = existing or AnalysisResultRow(id=uuid.uuid4(), session_id=session_id)
    for name, value in _COMPUTED_DEFAULTS.items():
        setattr(row, name, value)
    row.input_revision = input_revision
    row.execution_status = "RUNNING"
    row.run_id = run_id
    row.run_lease_until = lease_until
    if existing is None:
        db.add(row)
    db.flush()
    return row


def reset_if_exists(db: Session, session_id: uuid.UUID, input_revision: int) -> bool:
    """Зміна входу: поточний запис (якщо є) → NOT_CALCULATED без run_id і lease. Рядок не створюється."""
    row = get_result(db, session_id, for_update=True)
    if row is None:
        return False
    for name, value in _COMPUTED_DEFAULTS.items():
        setattr(row, name, value)
    row.input_revision = input_revision
    row.execution_status = "NOT_CALCULATED"
    row.run_id = None
    row.run_lease_until = None
    db.flush()
    return True


def fail_running(
    db: Session,
    session_id: uuid.UUID,
    error: dict[str, Any],
    *,
    run_id: uuid.UUID | None = None,
    expired_before: datetime | None = None,
) -> bool:
    """Умовний перехід RUNNING → FAILED одним оновленням.

    Умови: рядок ще RUNNING; за `run_id` — саме з цим запуском; за `expired_before` — lease уже сплив.
    Повертає, чи оновлено рядок: якщо ні, його вже закрило інше звернення, і другого запису немає (api.md §7).
    """
    stmt = (
        update(AnalysisResultRow)
        .where(AnalysisResultRow.session_id == session_id, AnalysisResultRow.execution_status == "RUNNING")
        .values(
            execution_status="FAILED",
            error=error,
            payload=None,
            coverage=None,
            outcome="UNDETERMINED",
            classification_complete=False,
            calculated_at=None,
            run_lease_until=None,
        )
        .execution_options(synchronize_session=False)
    )
    if run_id is not None:
        stmt = stmt.where(AnalysisResultRow.run_id == run_id)
    if expired_before is not None:
        stmt = stmt.where(AnalysisResultRow.run_lease_until <= expired_before)
    result = db.execute(stmt)
    assert isinstance(result, CursorResult)
    return result.rowcount > 0
