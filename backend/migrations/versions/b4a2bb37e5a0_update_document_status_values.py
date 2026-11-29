"""update document status values

Hand-written: autogenerate does not detect changes to enum values or CHECK
constraints. Replaces 'pending' with 'new' and renames the constraint from
file_status to document_status.

Revision ID: b4a2bb37e5a0
Revises: 66d3a184247d
Create Date: 2026-11-28 17:24:56.574072

"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

# revision identifiers, used by Alembic.
revision: str = "b4a2bb37e5a0"
down_revision: str | Sequence[str] | None = "66d3a184247d"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

OLD_STATUS = sa.Enum(
    "indexed",
    "pending",
    "stale",
    "failed",
    "missing",
    name="file_status",
    create_constraint=True,
)
NEW_STATUS = sa.Enum(
    "new",
    "indexed",
    "stale",
    "failed",
    "missing",
    name="document_status",
    create_constraint=True,
)


def upgrade() -> None:
    """Upgrade schema."""
    with op.batch_alter_table("documents", schema=None) as batch_op:
        batch_op.alter_column(
            "status", existing_type=OLD_STATUS, type_=sa.String(), existing_nullable=False
        )
    op.execute("UPDATE documents SET status = 'new' WHERE status = 'pending'")
    with op.batch_alter_table("documents", schema=None) as batch_op:
        batch_op.alter_column(
            "status", existing_type=sa.String(), type_=NEW_STATUS, existing_nullable=False
        )


def downgrade() -> None:
    """Downgrade schema."""
    with op.batch_alter_table("documents", schema=None) as batch_op:
        batch_op.alter_column(
            "status", existing_type=NEW_STATUS, type_=sa.String(), existing_nullable=False
        )
    op.execute("UPDATE documents SET status = 'pending' WHERE status = 'new'")
    with op.batch_alter_table("documents", schema=None) as batch_op:
        batch_op.alter_column(
            "status", existing_type=sa.String(), type_=OLD_STATUS, existing_nullable=False
        )
