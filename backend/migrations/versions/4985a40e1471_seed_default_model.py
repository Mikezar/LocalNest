"""seed default model

Revision ID: 4985a40e1471
Revises: 381348f88ce7
Create Date: 2026-12-05 18:24:10.000000

"""

import uuid
from collections.abc import Sequence
from datetime import UTC, datetime

import sqlalchemy as sa
from alembic import op

# revision identifiers, used by Alembic.
revision: str = "4985a40e1471"
down_revision: str | Sequence[str] | None = "381348f88ce7"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

# Frozen on purpose: what this migration inserted must not change when the code does.
# The id is fixed so later migrations can refer to this row.
DEFAULT_MODEL_ID = uuid.UUID("c8a592b8-72c3-42a2-9a8f-03b80228398a")

models = sa.table(
    "models",
    sa.column("id", sa.Uuid),
    sa.column("name", sa.String),
    sa.column("dimensions", sa.Integer),
    sa.column("max_tokens", sa.Integer),
    sa.column("languages", sa.JSON),
    sa.column("license", sa.String),
    sa.column("size_bytes", sa.Integer),
    sa.column("query_prefix", sa.String),
    sa.column("document_prefix", sa.String),
    sa.column("revision", sa.String),
    sa.column("is_builtin", sa.Boolean),
    sa.column("added_at", sa.DateTime),
)


def upgrade() -> None:
    """Seed all-MiniLM-L6-v2, pinned to the Hugging Face commit it was checked at."""
    op.bulk_insert(
        models,
        [
            {
                "id": DEFAULT_MODEL_ID,
                "name": "sentence-transformers/all-MiniLM-L6-v2",
                "dimensions": 384,
                "max_tokens": 256,
                "languages": ["en"],
                "license": "apache-2.0",
                "size_bytes": 90_868_376,
                "query_prefix": None,
                "document_prefix": None,
                "revision": "1110a243fdf4706b3f48f1d95db1a4f5529b4d41",
                "is_builtin": True,
                # Naive UTC, the format UtcDateTime stores.
                "added_at": datetime.now(UTC).replace(tzinfo=None),
            }
        ],
    )


def downgrade() -> None:
    """Remove the default model."""
    op.execute(models.delete().where(models.c.id == DEFAULT_MODEL_ID))
