import uuid

from fastapi.testclient import TestClient
from sqlalchemy.orm import Session, sessionmaker

from localnest.db.models import Document, DocumentStatus, utc_now

# The built-in model seeded by migration 4985a40e1471, with a fixed id.
MINILM_ID = "c8a592b8-72c3-42a2-9a8f-03b80228398a"


def _seed(client: TestClient, names: list[str]) -> dict[str, str]:
    """Adds documents straight into the database and returns their ids by name."""
    session_factory: sessionmaker[Session] = client.app.state.session_factory  # type: ignore[attr-defined]
    with session_factory() as session:
        documents = [
            Document(
                name=name,
                path_key=f"c:/{name}",
                display_path=f"C:\\{name}",
                extension=".txt",
                size_bytes=1,
                status=DocumentStatus.NEW,
                modified_at_disk=utc_now(),
            )
            for name in names
        ]
        session.add_all(documents)
        session.commit()
        return {document.name: str(document.id) for document in documents}


def _names(client: TestClient) -> list[str]:
    return sorted(document["name"] for document in client.get("/documents").json())


def test_delete_documents_removes_the_given_files_and_keeps_the_rest(client: TestClient) -> None:
    ids = _seed(client, ["a.txt", "b.txt", "c.txt"])
    # Queue them in an index, so the per-index rows that block a plain row delete exist.
    index_body = {"name": "MiniLM · 128", "model_id": MINILM_ID, "chunk_max_tokens": 128}
    assert client.post("/indexes", json=index_body).status_code == 201

    response = client.post("/documents/delete", json={"ids": [ids["a.txt"], ids["b.txt"]]})

    assert response.status_code == 204
    assert _names(client) == ["c.txt"]
    (index,) = client.get("/indexes").json()
    assert index["documents_total"] == 1


def test_delete_documents_ignores_unknown_ids(client: TestClient) -> None:
    ids = _seed(client, ["a.txt", "b.txt"])

    response = client.post("/documents/delete", json={"ids": [ids["a.txt"], str(uuid.uuid4())]})

    assert response.status_code == 204
    assert _names(client) == ["b.txt"]


def test_delete_documents_rejects_an_empty_list(client: TestClient) -> None:
    response = client.post("/documents/delete", json={"ids": []})

    assert response.status_code == 422


def test_sync_queues_a_job_and_reuses_a_queued_one(client: TestClient) -> None:
    first = client.post("/documents/sync")
    second = client.post("/documents/sync")

    assert first.status_code == 202
    assert first.json()["status"] == "queued"
    assert second.status_code == 202
    assert second.json()["job_id"] == first.json()["job_id"]
    assert [job["kind"] for job in client.get("/jobs").json()] == ["sync"]
