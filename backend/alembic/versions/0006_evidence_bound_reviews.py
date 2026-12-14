"""Evidence-bound decisions and explicit reviewer assignment.

Existing approvals deliberately have no fingerprint and require fresh review.
"""
from alembic import op
import sqlalchemy as sa

revision = "0006_evidence_bound_reviews"
down_revision = "0005_three_layer_status"
branch_labels = None
depends_on = None


def upgrade():
    with op.batch_alter_table("land_cases") as batch:
        batch.add_column(sa.Column("revision", sa.Integer(), nullable=False, server_default="1"))
        batch.add_column(sa.Column("assigned_reviewer_id", sa.String(), nullable=True))
        batch.create_foreign_key("fk_case_reviewer", "users", ["assigned_reviewer_id"], ["id"], ondelete="SET NULL")
        batch.create_index("ix_land_cases_assigned_reviewer_id", ["assigned_reviewer_id"])
    op.add_column("documents", sa.Column("model_advice_json", sa.Text(), nullable=False, server_default="{}"))
    op.add_column("discrepancies", sa.Column("evidence_fingerprint", sa.String(), nullable=False, server_default=""))
    op.add_column("resolution_steps", sa.Column("verified_fingerprint", sa.String(), nullable=True))
    op.add_column("resolution_steps", sa.Column("evidence_bindings_json", sa.Text(), nullable=False, server_default="[]"))
    op.add_column("resolution_steps", sa.Column("issue_context_json", sa.Text(), nullable=False, server_default="{}"))


def downgrade():
    op.drop_column("documents", "model_advice_json")
    for col in ("issue_context_json", "evidence_bindings_json", "verified_fingerprint"):
        op.drop_column("resolution_steps", col)
    op.drop_column("discrepancies", "evidence_fingerprint")
    with op.batch_alter_table("land_cases") as batch:
        batch.drop_index("ix_land_cases_assigned_reviewer_id")
        batch.drop_constraint("fk_case_reviewer", type_="foreignkey")
        batch.drop_column("assigned_reviewer_id")
        batch.drop_column("revision")
