import uuid
from collections.abc import Sequence
from typing import Protocol

from qdrant_client import QdrantClient, models

from localnest.indexing.models import VectorPoint

DOCUMENT_ID = "document_id"


class VectorStore(Protocol):
    def create_collection(self, index_id: uuid.UUID, dimensions: int) -> None:
        """Create the index's collection. Does nothing when it already exists."""
        ...

    def upsert(self, index_id: uuid.UUID, points: Sequence[VectorPoint]) -> None: ...

    def delete_points(self, index_id: uuid.UUID, chunk_ids: Sequence[uuid.UUID]) -> None: ...

    def delete_document(self, index_id: uuid.UUID, document_id: uuid.UUID) -> None: ...

    def drop_collection(self, index_id: uuid.UUID) -> None:
        """Drop the index's collection. Does nothing when it doesn't exist."""
        ...

    def count(self, index_id: uuid.UUID) -> int: ...


class QdrantVectorStore:
    """Stores chunk embeddings in Qdrant.

    Each index gets its own collection, so indexes never mix. Every vector is saved under
    the id of the chunk it came from, which links a search hit back to its chunk row.
    """

    def __init__(self, client: QdrantClient) -> None:
        self._client = client

    @staticmethod
    def collection_name(index_id: uuid.UUID) -> str:
        return f"index_{index_id.hex}"

    def create_collection(self, index_id: uuid.UUID, dimensions: int) -> None:
        name = self.collection_name(index_id)
        if self._client.collection_exists(name):
            return

        self._client.create_collection(
            name,
            vectors_config=models.VectorParams(size=dimensions, distance=models.Distance.COSINE),
        )

    def upsert(self, index_id: uuid.UUID, points: Sequence[VectorPoint]) -> None:
        if not points:
            return

        self._client.upsert(
            self.collection_name(index_id),
            points=[
                models.PointStruct(
                    id=str(point.chunk_id),
                    vector=point.vector,
                    payload={DOCUMENT_ID: str(point.document_id)},
                )
                for point in points
            ],
            wait=True,
        )

    def delete_points(self, index_id: uuid.UUID, chunk_ids: Sequence[uuid.UUID]) -> None:
        if not chunk_ids:
            return

        self._client.delete(
            self.collection_name(index_id),
            points_selector=models.PointIdsList(points=[str(chunk_id) for chunk_id in chunk_ids]),
            wait=True,
        )

    def delete_document(self, index_id: uuid.UUID, document_id: uuid.UUID) -> None:
        self._client.delete(
            self.collection_name(index_id),
            points_selector=models.FilterSelector(filter=_filter_document_by_id(document_id)),
            wait=True,
        )

    def drop_collection(self, index_id: uuid.UUID) -> None:
        name = self.collection_name(index_id)

        if self._client.collection_exists(name):
            self._client.delete_collection(name)

    def count(self, index_id: uuid.UUID) -> int:
        return self._client.count(self.collection_name(index_id), exact=True).count


def _filter_document_by_id(document_id: uuid.UUID) -> models.Filter:
    return models.Filter(
        must=[
            models.FieldCondition(key=DOCUMENT_ID, match=models.MatchValue(value=str(document_id)))
        ]
    )
