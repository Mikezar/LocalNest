import uuid
from datetime import datetime
from typing import Annotated

from pydantic import BaseModel, StringConstraints

from localnest.db.models import IndexDocumentStatus


class CreateIndexRequest(BaseModel):
    name: Annotated[str, StringConstraints(strip_whitespace=True, min_length=1)]
    model_id: uuid.UUID
    chunk_max_tokens: int


class IndexResponse(BaseModel):
    id: str
    name: str
    model_id: uuid.UUID
    embedding_model: str
    chunk_max_tokens: int
    dimension: int
    created_at: datetime
    documents_total: int
    documents_indexed: int
    documents_failed: int


class IndexedDocumentResponse(BaseModel):
    document_id: uuid.UUID
    index_id: uuid.UUID
    index_name: str
    status: IndexDocumentStatus
    error: str | None = None
    chunk_count: int | None = None
    indexed_at: datetime | None = None


class IndexedDocumentChunksResponse(BaseModel):
    chunk_id: uuid.UUID
    ordinal: int
    headings: list[str]
    text: str
