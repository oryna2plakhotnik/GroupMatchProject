"""create analysis_results

Один поточний запис аналізу на сесію (data-model.md §5, ADR-0005, ADR-0010).
CHECK лише зі списку data-model.md §5; умови за шляхом усередині JSONB перевіряє сервіс (Епік 3 §14.5).

Revision ID: 0004
Revises: 0003
"""

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

revision = "0004"
down_revision = "0003"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "analysis_results",
        sa.Column("id", postgresql.UUID(as_uuid=True), primary_key=True),
        sa.Column(
            "session_id",
            postgresql.UUID(as_uuid=True),
            sa.ForeignKey("sessions.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column("input_revision", sa.Integer(), nullable=False),
        sa.Column("execution_status", sa.String(), nullable=False, server_default="NOT_CALCULATED"),
        sa.Column("coverage", sa.String(), nullable=True),
        sa.Column("outcome", sa.String(), nullable=False, server_default="UNDETERMINED"),
        sa.Column("classification_complete", sa.Boolean(), nullable=False, server_default=sa.false()),
        sa.Column("run_id", postgresql.UUID(as_uuid=True), nullable=True),
        sa.Column("run_lease_until", sa.DateTime(timezone=True), nullable=True),
        sa.Column("payload", postgresql.JSONB(), nullable=True),
        sa.Column("error", postgresql.JSONB(), nullable=True),
        sa.Column("calculated_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()),
        sa.UniqueConstraint("session_id", name="uq_analysis_results_session"),
        sa.CheckConstraint("input_revision >= 0", name="ck_analysis_results_revision"),
        sa.CheckConstraint(
            "execution_status IN ('NOT_CALCULATED', 'RUNNING', 'COMPLETED', 'TIMED_OUT', 'FAILED')",
            name="ck_analysis_results_status",
        ),
        sa.CheckConstraint("coverage IN ('FULL', 'PARTIAL')", name="ck_analysis_results_coverage"),
        sa.CheckConstraint(
            "outcome IN ('COMPATIBLE_SELECTION_FOUND', 'NO_COMPATIBLE_SOLUTION', 'UNDETERMINED')",
            name="ck_analysis_results_outcome",
        ),
        sa.CheckConstraint(
            "execution_status <> 'RUNNING'"
            " OR (run_id IS NOT NULL AND run_lease_until IS NOT NULL AND payload IS NULL AND calculated_at IS NULL)",
            name="ck_analysis_results_running",
        ),
        sa.CheckConstraint(
            "execution_status <> 'COMPLETED'"
            " OR (classification_complete AND payload IS NOT NULL AND calculated_at IS NOT NULL)",
            name="ck_analysis_results_completed",
        ),
        sa.CheckConstraint(
            "execution_status <> 'TIMED_OUT' OR NOT classification_complete",
            name="ck_analysis_results_timed_out",
        ),
        sa.CheckConstraint(
            "execution_status <> 'NOT_CALCULATED'"
            " OR (outcome = 'UNDETERMINED' AND NOT classification_complete AND coverage IS NULL"
            " AND payload IS NULL AND error IS NULL AND calculated_at IS NULL"
            " AND run_id IS NULL AND run_lease_until IS NULL)",
            name="ck_analysis_results_not_calculated",
        ),
        sa.CheckConstraint(
            "execution_status <> 'FAILED' OR (error IS NOT NULL AND payload IS NULL)",
            name="ck_analysis_results_failed",
        ),
    )


def downgrade() -> None:
    op.drop_table("analysis_results")
