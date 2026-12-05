from datetime import datetime
from typing import Annotated

from pydantic import BaseModel, StringConstraints


class EmbeddingModelResponse(BaseModel):
    id: str
    display_name: str
    dimensions: int
    max_tokens: int
    languages: list[str]


class CreateIndexRequest(BaseModel):
    name: Annotated[str, StringConstraints(strip_whitespace=True, min_length=1)]
    embedding_model: str
    chunk_max_tokens: int


class IndexResponse(BaseModel):
    id: str
    name: str
    embedding_model: str
    chunk_max_tokens: int
    dimension: int
    created_at: datetime
