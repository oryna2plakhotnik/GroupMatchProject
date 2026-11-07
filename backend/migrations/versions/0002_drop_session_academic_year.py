"""drop sessions.academic_year_start

Сесія не має навчального року (data-model.md §2, епік §6).

Revision ID: 0002
Revises: 0001
"""
import sqlalchemy as sa
from alembic import op

revision = "0002"
down_revision = "0001"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.drop_constraint("ck_sessions_year", "sessions", type_="check")
    op.drop_column("sessions", "academic_year_start")


def downgrade() -> None:
    # Тимчасовий server_default потрібен для наявних рядків; після заповнення його знято.
    op.add_column(
        "sessions",
        sa.Column("academic_year_start", sa.Integer(), nullable=False, server_default="2000"),
    )
    op.alter_column("sessions", "academic_year_start", server_default=None)
    op.create_check_constraint("ck_sessions_year", "sessions", "academic_year_start BETWEEN 2000 AND 2100")
