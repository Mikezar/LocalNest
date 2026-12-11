"""add index documents and chunks

Revision ID: 689ce493a858
Revises: cb502cc40826
Create Date: 2026-12-11 16:25:32.465062

"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

# revision identifiers, used by Alembic.
revision: str = "689ce493a858"
down_revision: str | Sequence[str] | None = "cb502cc40826"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    """Add chunks and the indexing status of each document per index."""
    op.create_table(
        "chunks",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("document_id", sa.Uuid(), nullable=False),
        sa.Column("index_id", sa.Uuid(), nullable=False),
        sa.Column("text", sa.String(), nullable=False),
        sa.Column("headings", sa.JSON(), nullable=False),
        sa.Column("contextualized_text", sa.String(), nullable=False),
        sa.Column("ordinal", sa.Integer(), nullable=False),
        sa.ForeignKeyConstraint(
            ["document_id"],
            ["documents.id"],
            name=op.f("fk__chunks__document_id__documents"),
            ondelete="RESTRICT",
        ),
        sa.ForeignKeyConstraint(
            ["index_id"],
            ["indexes.id"],
            name=op.f("fk__chunks__index_id__indexes"),
            ondelete="RESTRICT",
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk__chunks")),
        sa.UniqueConstraint(
            "index_id",
            "document_id",
            "ordinal",
            name=op.f("uq__chunks__index_id_document_id_ordinal"),
        ),
    )
    op.create_table(
        "index_documents",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("index_id", sa.Uuid(), nullable=False),
        sa.Column("document_id", sa.Uuid(), nullable=False),
        sa.Column(
            "status",
            sa.Enum(
                "pending", "indexed", "failed", name="index_document_status", create_constraint=True
            ),
            nullable=False,
        ),
        sa.Column("error", sa.String(), nullable=True),
        sa.Column("indexed_at", sa.DateTime(), nullable=True),
        sa.Column("content_hash", sa.String(), nullable=True),
        sa.Column("chunk_count", sa.Integer(), nullable=True),
        sa.ForeignKeyConstraint(
            ["document_id"],
            ["documents.id"],
            name=op.f("fk__index_documents__document_id__documents"),
            ondelete="RESTRICT",
        ),
        sa.ForeignKeyConstraint(
            ["index_id"],
            ["indexes.id"],
            name=op.f("fk__index_documents__index_id__indexes"),
            ondelete="RESTRICT",
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk__index_documents")),
        sa.UniqueConstraint(
            "index_id", "document_id", name=op.f("uq__index_documents__index_id_document_id")
        ),
    )


def downgrade() -> None:
    """Drop the per-index document status and chunks."""
    op.drop_table("index_documents")
    op.drop_table("chunks")
