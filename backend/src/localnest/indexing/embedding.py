from collections.abc import Sequence
from pathlib import Path
from typing import Protocol

from sentence_transformers import SentenceTransformer

from localnest.indexing.errors import EmbeddingDimensionMismatchError
from localnest.indexing.models import ModelSpec

BATCH_SIZE = 32


class Embedder(Protocol):
    """Turns text into vectors, so that texts with similar meaning end up close together."""

    def embed_documents(self, model: ModelSpec, texts: Sequence[str]) -> list[list[float]]:
        """One vector per chunk of a document, in the same order as `texts`."""
        ...

    def embed_query(self, model: ModelSpec, text: str) -> list[float]:
        """The vector for a search query, to compare against the document vectors."""
        ...


class SentenceTransformerEmbedder:
    """Embeds text with sentence-transformers models stored in `models_dir`."""

    def __init__(self, models_dir: Path) -> None:
        self._models_dir = models_dir
        self._loaded: dict[tuple[str, str], SentenceTransformer] = {}

    def embed_documents(self, model: ModelSpec, texts: Sequence[str]) -> list[list[float]]:
        if not texts:
            return []

        return self._encode(model, list(texts), model.document_prefix)

    def embed_query(self, model: ModelSpec, text: str) -> list[float]:
        return self._encode(model, [text], model.query_prefix)[0]

    def _encode(self, model: ModelSpec, texts: list[str], prefix: str | None) -> list[list[float]]:
        vectors = self._get(model).encode(
            texts,
            prompt=prefix,
            batch_size=BATCH_SIZE,
            normalize_embeddings=True,
            convert_to_numpy=True,
        )
        result: list[list[float]] = vectors.tolist()
        return result

    def _get(self, model: ModelSpec) -> SentenceTransformer:
        key = (model.name, model.revision)
        if key not in self._loaded:
            self._loaded[key] = self._load(model)
        return self._loaded[key]

    def _load(self, model: ModelSpec) -> SentenceTransformer:
        from sentence_transformers import SentenceTransformer

        loaded = SentenceTransformer(
            model.name,
            revision=model.revision,
            cache_folder=str(self._models_dir),
            local_files_only=True,
        )
        actual = loaded.get_embedding_dimension()

        if actual != model.dimensions:
            raise EmbeddingDimensionMismatchError(model.name, model.dimensions, actual or 0)

        return loaded
