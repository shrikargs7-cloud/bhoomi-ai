"""Issue keys, rule execution status, and three-layer step status

Revision ID: 0005_three_layer_status
Revises: 0004_resolution_workflow
Create Date: 2026-11-25

Addresses review findings: a farmer could clear a blocking finding by marking
a step done, two issues under one rule shared a progress record, and a skipped
check was invisible.
"""

from alembic import op
import sqlalchemy as sa

revision = "0005_three_layer_status"
down_revision = "0004_resolution_workflow"
branch_labels = None
depends_on = None


def upgrade() -> None:
    # --- per-issue identity on findings ----------------------------------
    op.add_column(
        "discrepancies",
        sa.Column("issue_key", sa.String(), nullable=False, server_default=""),
    )
    op.create_index("ix_discrepancies_issue_key", "discrepancies", ["issue_key"])
    # Existing rows get the rule id as a coarse key, which is the old behaviour.
    op.execute("UPDATE discrepancies SET issue_key = rule_id WHERE issue_key = ''")

    # --- rule execution report on each run --------------------------------
    op.add_column(
        "workflow_runs",
        sa.Column("rule_status_json", sa.Text(), nullable=False, server_default="[]"),
    )

    # --- three-layer step status ------------------------------------------
    op.add_column(
        "resolution_steps",
        sa.Column("issue_key", sa.String(), nullable=False, server_default=""),
    )
    op.create_index("ix_resolution_steps_issue_key", "resolution_steps", ["issue_key"])
    op.add_column(
        "resolution_steps",
        sa.Column(
            "application_status", sa.String(), nullable=False, server_default="not_started"
        ),
    )
    op.add_column(
        "resolution_steps",
        sa.Column(
            "evidence_document_ids_json", sa.Text(), nullable=False, server_default="[]"
        ),
    )
    op.add_column(
        "resolution_steps",
        sa.Column(
            "verification_status", sa.String(), nullable=False, server_default="unverified"
        ),
    )
    op.add_column("resolution_steps", sa.Column("verified_by", sa.String(), nullable=True))
    op.add_column("resolution_steps", sa.Column("verified_at", sa.DateTime(), nullable=True))
    op.add_column(
        "resolution_steps", sa.Column("verification_notes", sa.Text(), nullable=True)
    )

    # Carry the old single status into the application layer. Anything the
    # farmer had marked 'completed' stays recorded as completed, but it no
    # longer clears a blocker on its own: verification_status defaults to
    # unverified, which is the point of the change.
    op.execute("UPDATE resolution_steps SET application_status = status")
    op.execute(
        "UPDATE resolution_steps SET application_status = 'completed' "
        "WHERE status = 'resolved'"
    )
    with op.batch_alter_table("resolution_steps") as batch:
        batch.drop_column("status")


def downgrade() -> None:
    op.add_column(
        "resolution_steps",
        sa.Column("status", sa.String(), nullable=False, server_default="not_started"),
    )
    op.execute("UPDATE resolution_steps SET status = application_status")
    for col in (
        "verification_notes",
        "verified_at",
        "verified_by",
        "verification_status",
        "evidence_document_ids_json",
        "application_status",
    ):
        op.drop_column("resolution_steps", col)
    op.drop_index("ix_resolution_steps_issue_key", table_name="resolution_steps")
    op.drop_column("resolution_steps", "issue_key")

    op.drop_column("workflow_runs", "rule_status_json")

    op.drop_index("ix_discrepancies_issue_key", table_name="discrepancies")
    op.drop_column("discrepancies", "issue_key")
