import uuid
from dataclasses import dataclass
from pathlib import Path

from localnest.db.models import Index, Model


@dataclass(frozen=True, slots=True, kw_only=True)
class ModelSpec:
    name: str
    revision: str
    dimensions: int
    query_prefix: str | None = None
    document_prefix: str | None = None


@dataclass(frozen=True, slots=True, kw_only=True)
class ChunkingSpec:
    model_name: str
    model_revision: str
    max_tokens: int


@dataclass(frozen=True, slots=True, kw_only=True)
class ProcessedChunk:
    text: str
    # Headings plus text
    contextualized_text: str
    headings: tuple[str, ...]


@dataclass(frozen=True, slots=True, kw_only=True)
class VectorPoint:
    chunk_id: uuid.UUID
    document_id: uuid.UUID
    vector: list[float]


@dataclass(frozen=True, slots=True, kw_only=True)
class IndexSettings:
    index_id: uuid.UUID
    model: ModelSpec
    chunking: ChunkingSpec

    @classmethod
    def from_index(cls, index: Index) -> IndexSettings:
        model: Model = index.model
        return cls(
            index_id=index.id,
            model=ModelSpec(
                name=model.name,
                revision=model.revision,
                dimensions=model.dimensions,
                query_prefix=model.query_prefix,
                document_prefix=model.document_prefix,
            ),
            chunking=ChunkingSpec(
                model_name=model.name,
                model_revision=model.revision,
                max_tokens=index.chunk_max_tokens,
            ),
        )


@dataclass(frozen=True, slots=True, kw_only=True)
class IndexProgress:
    """How far an index is built. Pending documents are total - indexed - failed."""

    total: int = 0
    indexed: int = 0
    failed: int = 0


@dataclass(frozen=True, slots=True, kw_only=True)
class DocumentProgress:
    """How far a document is indexed across the indexes. Pending: indexes - indexed - failed."""

    indexed: int = 0
    failed: int = 0


@dataclass(frozen=True, slots=True, kw_only=True)
class PendingFile:
    index_document_id: uuid.UUID
    document_id: uuid.UUID
    path: Path
    previous_hash: str | None


@dataclass(frozen=True, slots=True, kw_only=True)
class Unchanged:
    """The file's content matches its last successful index, so its chunks are current."""


@dataclass(frozen=True, slots=True, kw_only=True)
class Failed:
    error: str


@dataclass(frozen=True, slots=True, kw_only=True)
class Indexed:
    content_hash: str
    chunks: list[ProcessedChunk]
    vectors: list[list[float]]


type FileResult = Unchanged | Failed | Indexed
