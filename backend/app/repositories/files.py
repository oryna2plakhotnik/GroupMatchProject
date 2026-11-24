"""Доступ до таблиці source_files (data-model.md §3)."""

import uuid

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.db.models import SourceFileRow


def list_files(db: Session, session_id: uuid.UUID) -> list[SourceFileRow]:
    stmt = (
        select(SourceFileRow)
        .where(SourceFileRow.session_id == session_id)
        .order_by(SourceFileRow.source_type, SourceFileRow.slot_number)
    )
    return list(db.execute(stmt).scalars())


def get_file(db: Session, session_id: uuid.UUID, file_id: uuid.UUID) -> SourceFileRow | None:
    stmt = select(SourceFileRow).where(SourceFileRow.session_id == session_id, SourceFileRow.id == file_id)
    # populate_existing: сесія БД з `expire_on_commit=False` не оновлює об'єкт, що вже є в identity map, і повертала б
    # застарілий файл (той самий клас помилки, що для `SessionRow` у repositories/sessions.py).
    return db.execute(stmt.execution_options(populate_existing=True)).scalar_one_or_none()


def add_file(db: Session, row: SourceFileRow) -> None:
    db.add(row)
