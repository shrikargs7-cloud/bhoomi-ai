"""Discrepancy confidence and alternative explanations

Revision ID: 0003_discrepancy_confidence
Revises: 0002_jobs_versions_retention
Create Date: 2026-11-25
"""

from alembic import op
import sqlalchemy as sa

revision = "0003_discrepancy_confidence"
down_revision = "0002_jobs_versions_retention"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column(
        "discrepancies",
        sa.Column("confidence", sa.Float(), nullable=False, server_default="1.0"),
    )
    op.add_column(
        "discrepancies",
        sa.Column(
            "alternative_explanations_json", sa.Text(), nullable=False, server_default="[]"
        ),
    )


def downgrade() -> None:
    op.drop_column("discrepancies", "alternative_explanations_json")
    op.drop_column("discrepancies", "confidence")
