"""Мінімальна модель каркаса: лише `sessions` за docs/architecture/data-model.md §2.

Решта таблиць додається окремими міграціями на наступних етапах.
"""
import uuid
from datetime import datetime

from sqlalchemy import CheckConstraint, DateTime, Index, Integer, String, func
from sqlalchemy.dialects.postgresql import UUID
from sqlalchemy.orm import DeclarativeBase, Mapped, mapped_column


class Base(DeclarativeBase):
    pass


class SessionRow(Base):
    __tablename__ = "sessions"
    __table_args__ = (
        CheckConstraint("semester IN ('AUTUMN', 'SPRING', 'SUMMER')", name="ck_sessions_semester"),
        CheckConstraint("week_count BETWEEN 1 AND 30", name="ck_sessions_week_count"),
        CheckConstraint("academic_year_start BETWEEN 2000 AND 2100", name="ck_sessions_year"),
        CheckConstraint("input_revision >= 0", name="ck_sessions_revision"),
        CheckConstraint("expires_at > last_activity_at", name="ck_sessions_expiry"),
        Index("ix_sessions_expires_at", "expires_at"),
    )

    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True)
    academic_year_start: Mapped[int] = mapped_column(Integer)
    semester: Mapped[str] = mapped_column(String)
    week_count: Mapped[int] = mapped_column(Integer)
    input_revision: Mapped[int] = mapped_column(Integer, server_default="0")
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    last_activity_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    expires_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))
