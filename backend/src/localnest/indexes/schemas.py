from pydantic import BaseModel


class EmbeddingModelResponse(BaseModel):
    id: str
    display_name: str
    dimensions: int
    max_tokens: int
    languages: list[str]


class CreateIndexRequest(BaseModel):
    name: str
    embedding_model: str
    chunk_max_tokens: int


class IndexResponse(BaseModel):
    id: str
    name: str
    embedding_model: str
    chunk_max_tokens: int
    dimension: int
    created_at: str
