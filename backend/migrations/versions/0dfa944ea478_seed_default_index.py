"""seed default index

Revision ID: 0dfa944ea478
Revises: a2dc158ff956
Create Date: 2026-12-02 20:08:14.612386

"""

import uuid
from collections.abc import Sequence
from datetime import UTC, datetime

import sqlalchemy as sa
from alembic import op

# revision identifiers, used by Alembic.
revision: str = "0dfa944ea478"
down_revision: str | Sequence[str] | None = "a2dc158ff956"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

# Values are frozen here on purpose: later changes to the catalog or models must not
# change what this migration did.
DEFAULT_INDEX_NAME = "MiniLM · 256"

indexes = sa.table(
    "indexes",
    sa.column("id", sa.Uuid),
    sa.column("name", sa.String),
    sa.column("embedding_model", sa.String),
    sa.column("chunk_max_tokens", sa.Integer),
    sa.column("dimension", sa.Integer),
    sa.column("created_at", sa.DateTime),
)


def upgrade() -> None:
    """Seed the default index."""
    op.bulk_insert(
        indexes,
        [
            {
                "id": uuid.uuid4(),
                "name": DEFAULT_INDEX_NAME,
                "embedding_model": "sentence-transformers/all-MiniLM-L6-v2",
                "chunk_max_tokens": 256,
                "dimension": 384,
                # Naive UTC, the format UtcDateTime stores.
                "created_at": datetime.now(UTC).replace(tzinfo=None),
            }
        ],
    )


def downgrade() -> None:
    """Remove the default index."""
    op.execute(indexes.delete().where(indexes.c.name == DEFAULT_INDEX_NAME))
