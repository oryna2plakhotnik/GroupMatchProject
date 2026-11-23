"""Доступ до таблиць sessions і workspaces (data-model.md §2, §4)."""

import uuid
from datetime import datetime
from typing import Any, cast

from sqlalchemy import delete, select
from sqlalchemy.engine import CursorResult
from sqlalchemy.orm import Session

from app.db.models import SessionRow, WorkspaceRow


def get_session(db: Session, session_id: uuid.UUID, *, for_update: bool = False) -> SessionRow | None:
    stmt = select(SessionRow).where(SessionRow.id == session_id)
    if for_update:
        # populate_existing: `with_for_update` не оновлює об'єкт, який уже є в identity map (expire_on_commit=False),
        # тож без цього повторне блокувальне читання повертало б застарілу ревізію (api.md §5 «Атомарність»).
        stmt = stmt.with_for_update().execution_options(populate_existing=True)
    return db.execute(stmt).scalar_one_or_none()


def add_session(db: Session, row: SessionRow, changes: dict[str, Any]) -> None:
    db.add(row)
    db.flush()
    db.add(WorkspaceRow(session_id=row.id, changes=changes))


def get_workspace(db: Session, session_id: uuid.UUID) -> WorkspaceRow:
    return db.execute(select(WorkspaceRow).where(WorkspaceRow.session_id == session_id)).scalar_one()


def delete_expired_sessions(db: Session, moment: datetime) -> int:
    """Видаляє сесії з `expires_at <= moment` (та сама межа, що в перевірці доступу).

    Пов'язані workspaces і source_files видаляються каскадом.

    Рядок, який паралельний запит тримає через FOR UPDATE, DELETE чекає; якщо запит продовжив строк,
    умова WHERE після очікування вже не виконується, і сесія не видаляється.
    """
    statement = delete(SessionRow).where(SessionRow.expires_at <= moment).execution_options(synchronize_session=False)
    result = cast(CursorResult[Any], db.execute(statement))
    return result.rowcount
