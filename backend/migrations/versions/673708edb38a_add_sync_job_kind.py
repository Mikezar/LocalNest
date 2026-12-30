"""add sync job kind

Hand-written: autogenerate does not detect changes to enum values or CHECK
constraints. Lets the job_kind constraint accept 'sync'.

Revision ID: 673708edb38a
Revises: 689ce493a858
Create Date: 2026-12-30 12:00:00.000000

"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

# revision identifiers, used by Alembic.
revision: str = "673708edb38a"
down_revision: str | Sequence[str] | None = "689ce493a858"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

OLD_KIND = sa.Enum("scan", "index", name="job_kind", create_constraint=True)
NEW_KIND = sa.Enum("scan", "index", "sync", name="job_kind", create_constraint=True)


def upgrade() -> None:
    """Upgrade schema."""
    with op.batch_alter_table("jobs", schema=None) as batch_op:
        batch_op.alter_column(
            "kind", existing_type=OLD_KIND, type_=sa.String(), existing_nullable=False
        )
    with op.batch_alter_table("jobs", schema=None) as batch_op:
        batch_op.alter_column(
            "kind", existing_type=sa.String(), type_=NEW_KIND, existing_nullable=False
        )


def downgrade() -> None:
    """Downgrade schema."""
    with op.batch_alter_table("jobs", schema=None) as batch_op:
        batch_op.alter_column(
            "kind", existing_type=NEW_KIND, type_=sa.String(), existing_nullable=False
        )
    # The old constraint would reject these rows.
    op.execute("DELETE FROM jobs WHERE kind = 'sync'")
    with op.batch_alter_table("jobs", schema=None) as batch_op:
        batch_op.alter_column(
            "kind", existing_type=sa.String(), type_=OLD_KIND, existing_nullable=False
        )
