"""create sessions

Мінімальна початкова міграція каркаса (data-model.md §2).

Revision ID: 0001
Revises:
"""
import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

revision = "0001"
down_revision = None
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "sessions",
        sa.Column("id", postgresql.UUID(as_uuid=True), primary_key=True),
        sa.Column("academic_year_start", sa.Integer(), nullable=False),
        sa.Column("semester", sa.String(), nullable=False),
        sa.Column("week_count", sa.Integer(), nullable=False),
        sa.Column("input_revision", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()),
        sa.Column("last_activity_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()),
        sa.Column("expires_at", sa.DateTime(timezone=True), nullable=False),
        sa.CheckConstraint("semester IN ('AUTUMN', 'SPRING', 'SUMMER')", name="ck_sessions_semester"),
        sa.CheckConstraint("week_count BETWEEN 1 AND 30", name="ck_sessions_week_count"),
        sa.CheckConstraint("academic_year_start BETWEEN 2000 AND 2100", name="ck_sessions_year"),
        sa.CheckConstraint("input_revision >= 0", name="ck_sessions_revision"),
        sa.CheckConstraint("expires_at > last_activity_at", name="ck_sessions_expiry"),
    )
    op.create_index("ix_sessions_expires_at", "sessions", ["expires_at"])


def downgrade() -> None:
    op.drop_index("ix_sessions_expires_at", table_name="sessions")
    op.drop_table("sessions")
