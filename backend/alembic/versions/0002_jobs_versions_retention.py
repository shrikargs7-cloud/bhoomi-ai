"""Background processing jobs, document version history, retention bookkeeping

Revision ID: 0002_jobs_versions_retention
Revises: 0001_initial_schema
Create Date: 2026-11-25
"""

from alembic import op
import sqlalchemy as sa

revision = "0002_jobs_versions_retention"
down_revision = "0001_initial_schema"
branch_labels = None
depends_on = None


def upgrade() -> None:
    # --- land_cases: retention clock -------------------------------------
    op.add_column("land_cases", sa.Column("last_activity_at", sa.DateTime(), nullable=True))
    op.add_column("land_cases", sa.Column("purged_at", sa.DateTime(), nullable=True))
    op.add_column(
        "land_cases",
        sa.Column("retention_hold", sa.Boolean(), nullable=False, server_default=sa.false()),
    )
    # Existing rows get their creation time as the retention clock start.
    op.execute("UPDATE land_cases SET last_activity_at = created_at WHERE last_activity_at IS NULL")
    with op.batch_alter_table("land_cases") as batch:
        batch.alter_column("last_activity_at", nullable=False)
    op.create_index("ix_land_cases_last_activity_at", "land_cases", ["last_activity_at"])
    op.create_index("ix_land_cases_purged_at", "land_cases", ["purged_at"])

    # --- documents: version chain ----------------------------------------
    op.add_column(
        "documents",
        sa.Column("version", sa.Integer(), nullable=False, server_default="1"),
    )
    op.add_column(
        "documents",
        sa.Column("is_current", sa.Boolean(), nullable=False, server_default=sa.true()),
    )
    op.add_column("documents", sa.Column("superseded_by_id", sa.String(), nullable=True))
    op.add_column("documents", sa.Column("superseded_at", sa.DateTime(), nullable=True))
    op.add_column("documents", sa.Column("payload_purged_at", sa.DateTime(), nullable=True))
    op.create_index("ix_documents_is_current", "documents", ["is_current"])

    # --- processing_jobs --------------------------------------------------
    op.create_table(
        "processing_jobs",
        sa.Column("id", sa.String(), primary_key=True),
        sa.Column(
            "case_id",
            sa.String(),
            sa.ForeignKey("land_cases.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column("document_id", sa.String(), nullable=True),
        sa.Column("filename", sa.String(), nullable=False, server_default=""),
        sa.Column("status", sa.String(), nullable=False, server_default="queued"),
        sa.Column("stage", sa.String(), nullable=False, server_default="queued"),
        sa.Column("progress_pct", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("message", sa.Text(), nullable=True),
        sa.Column("error", sa.Text(), nullable=True),
        sa.Column("actor_name", sa.String(), nullable=False, server_default=""),
        sa.Column("actor_role", sa.String(), nullable=False, server_default=""),
        sa.Column("created_at", sa.DateTime(), nullable=False),
        sa.Column("updated_at", sa.DateTime(), nullable=False),
        sa.Column("finished_at", sa.DateTime(), nullable=True),
    )
    op.create_index("ix_processing_jobs_case_id", "processing_jobs", ["case_id"])
    op.create_index("ix_processing_jobs_document_id", "processing_jobs", ["document_id"])
    op.create_index("ix_processing_jobs_status", "processing_jobs", ["status"])
    op.create_index("ix_processing_jobs_created_at", "processing_jobs", ["created_at"])

    # --- retention_runs ---------------------------------------------------
    op.create_table(
        "retention_runs",
        sa.Column("id", sa.String(), primary_key=True),
        sa.Column("started_at", sa.DateTime(), nullable=False),
        sa.Column("finished_at", sa.DateTime(), nullable=True),
        sa.Column("retention_days", sa.Integer(), nullable=False, server_default="90"),
        sa.Column("dry_run", sa.Boolean(), nullable=False, server_default=sa.true()),
        sa.Column("cases_examined", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("cases_purged", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("documents_purged", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("files_deleted", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("bytes_reclaimed", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("skipped_held", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("triggered_by", sa.String(), nullable=False, server_default="scheduler"),
        sa.Column("details", sa.Text(), nullable=True),
    )
    op.create_index("ix_retention_runs_started_at", "retention_runs", ["started_at"])


def downgrade() -> None:
    op.drop_index("ix_retention_runs_started_at", table_name="retention_runs")
    op.drop_table("retention_runs")

    for idx in (
        "ix_processing_jobs_created_at",
        "ix_processing_jobs_status",
        "ix_processing_jobs_document_id",
        "ix_processing_jobs_case_id",
    ):
        op.drop_index(idx, table_name="processing_jobs")
    op.drop_table("processing_jobs")

    op.drop_index("ix_documents_is_current", table_name="documents")
    for col in ("payload_purged_at", "superseded_at", "superseded_by_id", "is_current", "version"):
        op.drop_column("documents", col)

    op.drop_index("ix_land_cases_purged_at", table_name="land_cases")
    op.drop_index("ix_land_cases_last_activity_at", table_name="land_cases")
    for col in ("retention_hold", "purged_at", "last_activity_at"):
        op.drop_column("land_cases", col)
