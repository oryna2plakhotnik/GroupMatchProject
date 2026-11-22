"""Моделі SQLAlchemy за docs/architecture/data-model.md §2–§5.

Джерело схеми — міграції Alembic. Частину CHECK-обмежень модель повторює, але ck_source_files_slot,
ck_source_files_state і ck_source_files_warnings_array (міграція 0003) визначені лише в міграціях:
ORM-модель їх не дублює. Так само CHECK-обмеження станів `analysis_results` визначені лише в міграції 0004.
"""

import uuid
from datetime import datetime
from typing import Any

from sqlalchemy import (
    CHAR,
    Boolean,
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


class AnalysisResultRow(Base):
    """Один поточний запис аналізу на сесію (data-model.md §5, ADR-0005).

    Модель не повторює жодного CHECK станів: усі вони визначені лише в міграції 0004.
    """

    __tablename__ = "analysis_results"
    __table_args__ = (UniqueConstraint("session_id", name="uq_analysis_results_session"),)

    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True)
    session_id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), ForeignKey("sessions.id", ondelete="CASCADE"))
    input_revision: Mapped[int] = mapped_column(Integer)
    execution_status: Mapped[str] = mapped_column(String, server_default="NOT_CALCULATED")
    coverage: Mapped[str | None] = mapped_column(String, nullable=True)
    outcome: Mapped[str] = mapped_column(String, server_default="UNDETERMINED")
    classification_complete: Mapped[bool] = mapped_column(Boolean, server_default="false")
    run_id: Mapped[uuid.UUID | None] = mapped_column(UUID(as_uuid=True), nullable=True)
    run_lease_until: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    # none_as_null: Python None → SQL NULL, інакше CHECK станів отримали б JSON null.
    payload: Mapped[dict[str, Any] | None] = mapped_column(JSONB(none_as_null=True), nullable=True)
    error: Mapped[dict[str, Any] | None] = mapped_column(JSONB(none_as_null=True), nullable=True)
    calculated_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), onupdate=func.now()
    )
