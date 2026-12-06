"""link indexes to models

Revision ID: cb502cc40826
Revises: 4985a40e1471
Create Date: 2026-12-05 18:24:20.000000

"""

import uuid
from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

# revision identifiers, used by Alembic.
revision: str = "cb502cc40826"
down_revision: str | Sequence[str] | None = "4985a40e1471"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

# The row seeded by 4985a40e1471. Repeated, not imported: migrations stay self-contained.
DEFAULT_MODEL_ID = uuid.UUID("c8a592b8-72c3-42a2-9a8f-03b80228398a")
DEFAULT_MODEL_NAME = "sentence-transformers/all-MiniLM-L6-v2"

indexes = sa.table(
    "indexes",
    sa.column("model_id", sa.Uuid),
    sa.column("embedding_model", sa.String),
    sa.column("dimension", sa.Integer),
)
models = sa.table(
    "models",
    sa.column("id", sa.Uuid),
    sa.column("name", sa.String),
    sa.column("dimensions", sa.Integer),
)


def upgrade() -> None:
    """Replace the model name and dimension on indexes with a foreign key to models."""
    # Nullable first, so existing indexes can be pointed at their model before it is required.
    with op.batch_alter_table("indexes", schema=None) as batch_op:
        batch_op.add_column(sa.Column("model_id", sa.Uuid(), nullable=True))

    op.execute(
        indexes.update()
        .where(indexes.c.embedding_model == DEFAULT_MODEL_NAME)
        .values(model_id=DEFAULT_MODEL_ID)
    )
    # Until now MiniLM was the only model an index could use, so this matches nothing;
    # it only guards the NOT NULL below against hand-edited rows.
    op.execute(indexes.delete().where(indexes.c.model_id.is_(None)))

    with op.batch_alter_table("indexes", schema=None) as batch_op:
        batch_op.alter_column("model_id", existing_type=sa.Uuid(), nullable=False)
        batch_op.create_foreign_key(
            batch_op.f("fk__indexes__model_id__models"),
            "models",
            ["model_id"],
            ["id"],
            ondelete="RESTRICT",
        )
        batch_op.drop_column("embedding_model")
        batch_op.drop_column("dimension")


def downgrade() -> None:
    """Copy the model name and dimension back onto indexes and drop the foreign key."""
    with op.batch_alter_table("indexes", schema=None) as batch_op:
        batch_op.add_column(sa.Column("embedding_model", sa.String(), nullable=True))
        batch_op.add_column(sa.Column("dimension", sa.Integer(), nullable=True))

    model = models.alias()
    op.execute(
        indexes.update().values(
            embedding_model=sa.select(model.c.name)
            .where(model.c.id == indexes.c.model_id)
            .scalar_subquery(),
            dimension=sa.select(model.c.dimensions)
            .where(model.c.id == indexes.c.model_id)
            .scalar_subquery(),
        )
    )

    with op.batch_alter_table("indexes", schema=None) as batch_op:
        batch_op.alter_column("embedding_model", existing_type=sa.String(), nullable=False)
        batch_op.alter_column("dimension", existing_type=sa.Integer(), nullable=False)
        batch_op.drop_constraint(batch_op.f("fk__indexes__model_id__models"), type_="foreignkey")
        batch_op.drop_column("model_id")
