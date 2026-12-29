import hashlib
import math
from collections.abc import Sequence
from pathlib import Path

from localnest.indexing.errors import DocumentProcessingError
from localnest.indexing.models import ChunkingSpec, ModelSpec, ProcessedChunk


class FakeDocumentProcessor:
    """One chunk per non-empty line. Files named in `failing` raise DocumentProcessingError."""

    def __init__(self) -> None:
        self.failing: set[str] = set()
        self.processed: list[tuple[Path, ChunkingSpec]] = []

    def process(self, path: Path, spec: ChunkingSpec) -> list[ProcessedChunk]:
        self.processed.append((path, spec))
        if path.name in self.failing:
            raise DocumentProcessingError(path.name, "fake failure")
        lines = [line.strip() for line in path.read_text().splitlines() if line.strip()]
        return [ProcessedChunk(text=line, contextualized_text=line, headings=()) for line in lines]


class FakeModelDownloader:
    """Records which models were made available, without downloading anything."""

    def __init__(self) -> None:
        self.ensured: list[ModelSpec] = []

    def ensure_downloaded(self, model: ModelSpec) -> None:
        self.ensured.append(model)


class FakeEmbedder:
    """Unit vectors derived from a hash of the text, so equal texts get equal vectors."""

    def __init__(self) -> None:
        self.embedded: list[tuple[ModelSpec, list[str]]] = []

    def embed_documents(self, model: ModelSpec, texts: Sequence[str]) -> list[list[float]]:
        self.embedded.append((model, list(texts)))
        return [_vector(text, model.dimensions) for text in texts]

    def embed_query(self, model: ModelSpec, text: str) -> list[float]:
        return _vector(text, model.dimensions)


def _vector(text: str, dimensions: int) -> list[float]:
    digest = hashlib.sha256(text.encode()).digest()
    values = [digest[i % len(digest)] - 127.5 for i in range(dimensions)]
    length = math.sqrt(sum(value * value for value in values))
    return [value / length for value in values]
