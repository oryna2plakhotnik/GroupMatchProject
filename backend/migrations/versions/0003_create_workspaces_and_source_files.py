"""create workspaces and source_files

data-model.md §3–§4.

Revision ID: 0003
Revises: 0002
"""
import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

revision = "0003"
down_revision = "0002"
branch_labels = None
depends_on = None

EMPTY_CHANGES = (
    '{"schemaVersion": 1, "planListConfirmed": false, "manualDisciplines": [], "manualGroups": [], '
    '"manualLessons": [], "mappings": [], "disciplineTypeEdits": [], "disciplineSemesterEdits": [], '
    '"recordEdits": [], "suppressedRecords": [], "noScheduledClassesDisciplineIds": [], '
    '"confirmedGroupIds": [], "periodConfirmations": [], "duplicateDecisions": []}'
)


def upgrade() -> None:
    op.create_table(
        "workspaces",
        sa.Column(
            "session_id",
            postgresql.UUID(as_uuid=True),
            sa.ForeignKey("sessions.id", ondelete="CASCADE"),
            primary_key=True,
        ),
        sa.Column(
            "changes",
            postgresql.JSONB(),
            nullable=False,
            server_default=sa.text(f"'{EMPTY_CHANGES}'::jsonb"),
        ),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()),
        sa.CheckConstraint("jsonb_typeof(changes) = 'object'", name="ck_workspaces_changes_object"),
    )

    op.create_table(
        "source_files",
        sa.Column("id", postgresql.UUID(as_uuid=True), primary_key=True),
        sa.Column(
            "session_id",
            postgresql.UUID(as_uuid=True),
            sa.ForeignKey("sessions.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column("source_type", sa.String(), nullable=False),
        sa.Column("slot_number", sa.Integer(), nullable=False),
        sa.Column("filename", sa.String(), nullable=False),
        sa.Column("format", sa.String(), nullable=False),
        sa.Column("generation", sa.Integer(), nullable=False, server_default="1"),
        sa.Column("content_hash", sa.CHAR(64), nullable=False),
        sa.Column("status", sa.String(), nullable=False),
        sa.Column("payload", postgresql.JSONB(), nullable=True),
        sa.Column("warnings", postgresql.JSONB(), nullable=False, server_default=sa.text("'[]'::jsonb")),
        sa.Column("error", postgresql.JSONB(), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()),
        sa.UniqueConstraint("session_id", "source_type", "slot_number", name="uq_source_files_slot"),
        sa.CheckConstraint("source_type IN ('INP', 'SCHEDULE')", name="ck_source_files_source_type"),
        sa.CheckConstraint("format IN ('PDF', 'XLSX', 'DOCX', 'OTHER')", name="ck_source_files_format"),
        sa.CheckConstraint(
            "status IN ('PROCESSING', 'PROCESSED', 'PROCESSED_WITH_WARNINGS', 'FAILED')",
            name="ck_source_files_status",
        ),
        sa.CheckConstraint("generation >= 1", name="ck_source_files_generation"),
        sa.CheckConstraint(
            "(source_type = 'INP' AND slot_number = 1) OR (source_type = 'SCHEDULE' AND slot_number BETWEEN 1 AND 20)",
            name="ck_source_files_slot",
        ),
        sa.CheckConstraint(
            "(status = 'PROCESSING' AND payload IS NULL AND error IS NULL)"
            " OR (status = 'FAILED' AND payload IS NULL AND error IS NOT NULL)"
            " OR (status IN ('PROCESSED', 'PROCESSED_WITH_WARNINGS') AND payload IS NOT NULL AND error IS NULL)",
            name="ck_source_files_state",
        ),
        sa.CheckConstraint("jsonb_typeof(warnings) = 'array'", name="ck_source_files_warnings_array"),
    )
    op.create_index(
        "ix_source_files_content_hash", "source_files", ["session_id", "source_type", "content_hash"]
    )


def downgrade() -> None:
    op.drop_index("ix_source_files_content_hash", table_name="source_files")
    op.drop_table("source_files")
    op.drop_table("workspaces")
