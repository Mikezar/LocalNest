import uuid
from datetime import datetime
from typing import Annotated

from pydantic import BaseModel, StringConstraints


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
