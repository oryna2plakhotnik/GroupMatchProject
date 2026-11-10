"""Моделі SQLAlchemy за docs/architecture/data-model.md §2–§4.

Джерело схеми — міграції Alembic. Частину CHECK-обмежень модель повторює, але ck_source_files_slot,
ck_source_files_state і ck_source_files_warnings_array (міграція 0003) визначені лише в міграціях:
ORM-модель їх не дублює.
`analysis_results` у першому епіку не створюється.
"""

import uuid
from datetime import datetime
from typing import Any

from sqlalchemy import (
    CHAR,
    CheckConstraint,
    DateTime,
    ForeignKey,
    Index,
    Integer,
    String,
    UniqueConstraint,
    func,
)
from sqlalchemy.dialects.postgresql import JSONB, UUID
from sqlalchemy.orm import DeclarativeBase, Mapped, mapped_column


class Base(DeclarativeBase):
    pass


class SessionRow(Base):
    __tablename__ = "sessions"
    __table_args__ = (
        CheckConstraint("semester IN ('AUTUMN', 'SPRING', 'SUMMER')", name="ck_sessions_semester"),
        CheckConstraint("week_count BETWEEN 1 AND 30", name="ck_sessions_week_count"),
        CheckConstraint("input_revision >= 0", name="ck_sessions_revision"),
        CheckConstraint("expires_at > last_activity_at", name="ck_sessions_expiry"),
        Index("ix_sessions_expires_at", "expires_at"),
    )

    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True)
    semester: Mapped[str] = mapped_column(String)
    week_count: Mapped[int] = mapped_column(Integer)
    input_revision: Mapped[int] = mapped_column(Integer, server_default="0")
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    last_activity_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    expires_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))


class WorkspaceRow(Base):
    __tablename__ = "workspaces"
    __table_args__ = (CheckConstraint("jsonb_typeof(changes) = 'object'", name="ck_workspaces_changes_object"),)

    session_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("sessions.id", ondelete="CASCADE"), primary_key=True
    )
    changes: Mapped[dict[str, Any]] = mapped_column(JSONB)
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), onupdate=func.now()
    )


class SourceFileRow(Base):
    __tablename__ = "source_files"
    __table_args__ = (
        UniqueConstraint("session_id", "source_type", "slot_number", name="uq_source_files_slot"),
        CheckConstraint("source_type IN ('INP', 'SCHEDULE')", name="ck_source_files_source_type"),
        CheckConstraint("format IN ('PDF', 'XLSX', 'DOCX', 'OTHER')", name="ck_source_files_format"),
        CheckConstraint(
            "status IN ('PROCESSING', 'PROCESSED', 'PROCESSED_WITH_WARNINGS', 'FAILED')",
            name="ck_source_files_status",
        ),
        CheckConstraint("generation >= 1", name="ck_source_files_generation"),
        Index("ix_source_files_content_hash", "session_id", "source_type", "content_hash"),
    )

    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True)
    session_id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), ForeignKey("sessions.id", ondelete="CASCADE"))
    source_type: Mapped[str] = mapped_column(String)
    slot_number: Mapped[int] = mapped_column(Integer)
    filename: Mapped[str] = mapped_column(String)
    format: Mapped[str] = mapped_column(String)
    generation: Mapped[int] = mapped_column(Integer, server_default="1")
    content_hash: Mapped[str] = mapped_column(CHAR(64))
    status: Mapped[str] = mapped_column(String)
    payload: Mapped[dict[str, Any] | None] = mapped_column(JSONB(none_as_null=True), nullable=True)
    warnings: Mapped[list[dict[str, Any]]] = mapped_column(JSONB, server_default="[]")
    error: Mapped[dict[str, Any] | None] = mapped_column(JSONB(none_as_null=True), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
