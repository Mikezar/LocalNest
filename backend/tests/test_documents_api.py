import uuid
from pathlib import Path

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


def _seed_on_disk(client: TestClient, directory: Path, contents: dict[str, str]) -> dict[str, str]:
    """Writes the files and adds a document for each; returns their ids by name."""
    session_factory: sessionmaker[Session] = client.app.state.session_factory  # type: ignore[attr-defined]
    documents = []
    for name, text in contents.items():
        path = directory / name
        path.write_text(text, encoding="utf-8")
        documents.append(
            Document(
                name=name,
                path_key=path.as_posix().casefold(),
                display_path=str(path),
                extension=path.suffix,
                size_bytes=path.stat().st_size,
                status=DocumentStatus.NEW,
                modified_at_disk=utc_now(),
            )
        )
    with session_factory() as session:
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


def test_file_is_served_inline_with_its_media_type(client: TestClient, tmp_path: Path) -> None:
    ids = _seed_on_disk(client, tmp_path, {"notes.txt": "alpha", "guide.md": "# beta"})

    text = client.get(f"/documents/{ids['notes.txt']}/file")
    markdown = client.get(f"/documents/{ids['guide.md']}/file")

    assert text.status_code == 200
    assert text.content == b"alpha"
    assert text.headers["content-type"].startswith("text/plain")
    assert text.headers["content-disposition"].startswith("inline")
    assert markdown.content == b"# beta"
    assert markdown.headers["content-type"].startswith("text/markdown")


def test_file_of_an_unknown_document_is_not_found(client: TestClient) -> None:
    response = client.get(f"/documents/{uuid.uuid4()}/file")

    assert response.status_code == 404
    assert response.json()["detail"] == "Document not found"


def test_file_gone_from_disk_is_not_found(client: TestClient, tmp_path: Path) -> None:
    ids = _seed_on_disk(client, tmp_path, {"notes.txt": "alpha"})
    (tmp_path / "notes.txt").unlink()

    response = client.get(f"/documents/{ids['notes.txt']}/file")

    assert response.status_code == 404
    assert response.json()["detail"] == "The file is not on disk"
