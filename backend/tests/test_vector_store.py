import uuid
from collections.abc import Iterator

import pytest
from qdrant_client import QdrantClient

from localnest.indexing.models import VectorPoint
from localnest.indexing.vectors import QdrantVectorStore

DIMENSIONS = 4


@pytest.fixture
def client() -> Iterator[QdrantClient]:
    client = QdrantClient(":memory:")
    yield client
    client.close()


@pytest.fixture
def store(client: QdrantClient) -> QdrantVectorStore:
    return QdrantVectorStore(client)


def points_for(document_id: uuid.UUID, count: int) -> list[VectorPoint]:
    return [
        VectorPoint(chunk_id=uuid.uuid4(), document_id=document_id, vector=[1.0, 0.0, 0.0, 0.0])
        for _ in range(count)
    ]


def test_create_collection_is_idempotent(store: QdrantVectorStore, client: QdrantClient) -> None:
    index_id = uuid.uuid4()

    store.create_collection(index_id, DIMENSIONS)
    store.create_collection(index_id, DIMENSIONS)

    assert client.collection_exists(QdrantVectorStore.collection_name(index_id))
    assert store.count(index_id) == 0


def test_upsert_by_chunk_id_does_not_duplicate(store: QdrantVectorStore) -> None:
    index_id = uuid.uuid4()
    store.create_collection(index_id, DIMENSIONS)
    points = points_for(uuid.uuid4(), 3)

    store.upsert(index_id, points)
    store.upsert(index_id, points)

    assert store.count(index_id) == 3


def test_delete_documents_removes_only_their_points(store: QdrantVectorStore) -> None:
    index_id = uuid.uuid4()
    store.create_collection(index_id, DIMENSIONS)
    kept, first, second = uuid.uuid4(), uuid.uuid4(), uuid.uuid4()
    store.upsert(index_id, points_for(kept, 2) + points_for(first, 3) + points_for(second, 1))

    store.delete_documents(index_id, [first, second])

    assert store.count(index_id) == 2


def test_delete_documents_tolerates_a_missing_collection(
    store: QdrantVectorStore, client: QdrantClient
) -> None:
    index_id = uuid.uuid4()

    store.delete_documents(index_id, [uuid.uuid4()])

    assert not client.collection_exists(QdrantVectorStore.collection_name(index_id))


def test_delete_documents_with_no_ids_does_nothing(store: QdrantVectorStore) -> None:
    index_id = uuid.uuid4()
    store.create_collection(index_id, DIMENSIONS)
    store.upsert(index_id, points_for(uuid.uuid4(), 2))

    store.delete_documents(index_id, [])

    assert store.count(index_id) == 2


def test_indexes_have_separate_collections(store: QdrantVectorStore) -> None:
    first, second = uuid.uuid4(), uuid.uuid4()
    store.create_collection(first, DIMENSIONS)
    store.create_collection(second, 8)
    document_id = uuid.uuid4()

    store.upsert(first, points_for(document_id, 2))

    assert store.count(first) == 2
    assert store.count(second) == 0


def test_drop_collection_is_idempotent(store: QdrantVectorStore, client: QdrantClient) -> None:
    index_id = uuid.uuid4()
    store.create_collection(index_id, DIMENSIONS)
    store.upsert(index_id, points_for(uuid.uuid4(), 1))

    store.drop_collection(index_id)
    store.drop_collection(index_id)

    assert not client.collection_exists(QdrantVectorStore.collection_name(index_id))


def test_upsert_with_no_points_does_nothing(store: QdrantVectorStore) -> None:
    index_id = uuid.uuid4()
    store.create_collection(index_id, DIMENSIONS)

    store.upsert(index_id, [])

    assert store.count(index_id) == 0
