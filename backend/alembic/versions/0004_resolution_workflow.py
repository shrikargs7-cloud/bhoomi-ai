"""Case goals and resolution step progress

Revision ID: 0004_resolution_workflow
Revises: 0003_discrepancy_confidence
Create Date: 2026-11-25
"""

from alembic import op
import sqlalchemy as sa

revision = "0004_resolution_workflow"
down_revision = "0003_discrepancy_confidence"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column("land_cases", sa.Column("goal_code", sa.String(), nullable=True))
    op.add_column("land_cases", sa.Column("goal_set_at", sa.DateTime(), nullable=True))
    op.create_index("ix_land_cases_goal_code", "land_cases", ["goal_code"])

    op.create_table(
        "resolution_steps",
        sa.Column("id", sa.String(), primary_key=True),
        sa.Column(
            "case_id",
            sa.String(),
            sa.ForeignKey("land_cases.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column("goal_code", sa.String(), nullable=False),
        sa.Column("step_key", sa.String(), nullable=False),
        sa.Column("status", sa.String(), nullable=False, server_default="not_started"),
        sa.Column("farmer_notes", sa.Text(), nullable=True),
        sa.Column("reference_number", sa.String(), nullable=True),
        sa.Column("started_at", sa.DateTime(), nullable=True),
        sa.Column("completed_at", sa.DateTime(), nullable=True),
        sa.Column("updated_at", sa.DateTime(), nullable=False),
        sa.Column("updated_by", sa.String(), nullable=False, server_default=""),
    )
    op.create_index("ix_resolution_steps_case_id", "resolution_steps", ["case_id"])
    op.create_index("ix_resolution_steps_goal_code", "resolution_steps", ["goal_code"])
    op.create_index("ix_resolution_steps_step_key", "resolution_steps", ["step_key"])
    # One row per step per goal per case: the progress record is unique.
    op.create_index(
        "ix_resolution_steps_unique",
        "resolution_steps",
        ["case_id", "goal_code", "step_key"],
        unique=True,
    )


def downgrade() -> None:
    for idx in (
        "ix_resolution_steps_unique",
        "ix_resolution_steps_step_key",
        "ix_resolution_steps_goal_code",
        "ix_resolution_steps_case_id",
    ):
        op.drop_index(idx, table_name="resolution_steps")
    op.drop_table("resolution_steps")

    op.drop_index("ix_land_cases_goal_code", table_name="land_cases")
    op.drop_column("land_cases", "goal_set_at")
    op.drop_column("land_cases", "goal_code")
