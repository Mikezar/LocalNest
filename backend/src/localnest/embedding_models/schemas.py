import uuid
from datetime import datetime
from typing import Annotated

from pydantic import BaseModel, StringConstraints

Prefix = Annotated[str, StringConstraints(max_length=200)]


class EmbeddingModelResponse(BaseModel):
    id: uuid.UUID
    # The Hugging Face id, e.g. "sentence-transformers/all-MiniLM-L6-v2".
    name: str
    display_name: str
    dimensions: int
    max_tokens: int
    languages: list[str]
    license: str
    size_bytes: int
    revision: str
    query_prefix: str | None
    document_prefix: str | None
    is_builtin: bool
    # How many indexes use the model; it can only be removed at 0.
    index_count: int
    added_at: datetime


class HubModelResponse(BaseModel):
    name: str
    display_name: str
    downloads: int
    likes: int
    license: str
    languages: list[str]
    parameters: int | None
    already_added: bool
    size_bytes: int


class AddModelRequest(BaseModel):
    name: Annotated[str, StringConstraints(strip_whitespace=True, min_length=3, max_length=200)]
    query_prefix: Prefix | None = None
    document_prefix: Prefix | None = None
