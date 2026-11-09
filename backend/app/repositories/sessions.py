"""Доступ до таблиць sessions і workspaces (data-model.md §2, §4)."""

import uuid
from typing import Any

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.db.models import SessionRow, WorkspaceRow


def get_session(db: Session, session_id: uuid.UUID, *, for_update: bool = False) -> SessionRow | None:
    stmt = select(SessionRow).where(SessionRow.id == session_id)
    if for_update:
        stmt = stmt.with_for_update()
    return db.execute(stmt).scalar_one_or_none()


def add_session(db: Session, row: SessionRow, changes: dict[str, Any]) -> None:
    db.add(row)
    db.flush()
    db.add(WorkspaceRow(session_id=row.id, changes=changes))


def get_workspace(db: Session, session_id: uuid.UUID) -> WorkspaceRow:
    return db.execute(select(WorkspaceRow).where(WorkspaceRow.session_id == session_id)).scalar_one()
