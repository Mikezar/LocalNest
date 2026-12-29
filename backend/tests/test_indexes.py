import uuid
from collections.abc import Iterator
from pathlib import Path

import pytest
from fastapi.testclient import TestClient
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session, sessionmaker

from localnest.db.models import Document, DocumentStatus, Model, utc_now
from localnest.main import app

MINILM = "sentence-transformers/all-MiniLM-L6-v2"
# The built-in model seeded by migration 4985a40e1471, with a fixed id.
MINILM_ID = "c8a592b8-72c3-42a2-9a8f-03b80228398a"


@pytest.fixture
def data_dir(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> Path:
    data_dir = tmp_path / "data"
    monkeypatch.setenv("LOCALNEST_DATA_DIR", str(data_dir))
    monkeypatch.setenv("LOCALNEST_WORKER_ENABLED", "false")
    return data_dir


@pytest.fixture
def client(data_dir: Path) -> Iterator[TestClient]:
    with TestClient(app) as client:
        yield client


def _body(**overrides: object) -> dict[str, object]:
    body: dict[str, object] = {
        "name": "MiniLM · 128",
        "model_id": MINILM_ID,
        "chunk_max_tokens": 128,
    }
    return {**body, **overrides}


def test_documents_report_how_many_indexes_have_them(client: TestClient) -> None:
    session_factory: sessionmaker[Session] = client.app.state.session_factory  # type: ignore[attr-defined]
    with session_factory() as session:
        session.add(
            Document(
                name="a.txt",
                path_key="c:/a.txt",
                display_path="C:\a.txt",
                extension=".txt",
                size_bytes=1,
                status=DocumentStatus.NEW,
                modified_at_disk=utc_now(),
            )
        )
        session.commit()
    assert client.get("/documents").json()[0]["indexes_total"] == 0

    client.post("/indexes", json=_body())

    (document,) = client.get("/documents").json()
    assert document["indexes_total"] == 1
    assert document["indexes_indexed"] == 0
    assert document["indexes_failed"] == 0


def test_a_fresh_install_has_no_indexes(client: TestClient) -> None:
    # Indexes are only ever created by the user, choosing a model.
    assert client.get("/indexes").json() == []


def test_created_indexes_survive_a_restart(data_dir: Path) -> None:
    with TestClient(app) as client:
        created = client.post("/indexes", json=_body()).json()
    with TestClient(app) as client:
        indexes = client.get("/indexes").json()

    assert indexes == [created]


def test_create_index_takes_the_model_facts_from_the_model(client: TestClient) -> None:
    response = client.post("/indexes", json=_body())

    assert response.status_code == 201
    created = response.json()
    assert created["name"] == "MiniLM · 128"
    assert created["model_id"] == MINILM_ID
    assert created["embedding_model"] == MINILM
    assert created["chunk_max_tokens"] == 128
    assert created["dimension"] == 384
    uuid.UUID(created["id"])
    assert created in client.get("/indexes").json()


def test_indexes_are_listed_newest_first(client: TestClient) -> None:
    client.post("/indexes", json=_body(name="second"))
    client.post("/indexes", json=_body(name="third"))

    names = [index["name"] for index in client.get("/indexes").json()]

    assert names == ["third", "second"]


def test_create_index_rejects_an_unknown_model(client: TestClient) -> None:
    response = client.post("/indexes", json=_body(model_id=str(uuid.uuid4())))

    assert response.status_code == 400
    assert client.get("/indexes").json() == []


@pytest.mark.parametrize("chunk_max_tokens", [63, 257])
def test_create_index_rejects_a_chunk_size_outside_the_model_limits(
    client: TestClient, chunk_max_tokens: int
) -> None:
    response = client.post("/indexes", json=_body(chunk_max_tokens=chunk_max_tokens))

    assert response.status_code == 422
    assert client.get("/indexes").json() == []


@pytest.mark.parametrize("chunk_max_tokens", [64, 256])
def test_create_index_accepts_the_chunk_size_limits(
    client: TestClient, chunk_max_tokens: int
) -> None:
    response = client.post(
        "/indexes", json=_body(name=f"edge {chunk_max_tokens}", chunk_max_tokens=chunk_max_tokens)
    )

    assert response.status_code == 201


def test_create_index_rejects_a_duplicate_name(client: TestClient) -> None:
    assert client.post("/indexes", json=_body()).status_code == 201

    response = client.post("/indexes", json=_body())

    assert response.status_code == 409
    assert len(client.get("/indexes").json()) == 1


def test_create_index_rejects_a_blank_name(client: TestClient) -> None:
    response = client.post("/indexes", json=_body(name="   "))

    assert response.status_code == 422


def test_delete_index_removes_it(client: TestClient) -> None:
    created = client.post("/indexes", json=_body()).json()

    response = client.delete(f"/indexes/{created['id']}")

    assert response.status_code == 204
    assert created not in client.get("/indexes").json()


def test_delete_unknown_index_returns_404(client: TestClient) -> None:
    response = client.delete(f"/indexes/{uuid.uuid4()}")

    assert response.status_code == 404


def test_a_model_in_use_cannot_be_deleted(client: TestClient) -> None:
    client.post("/indexes", json=_body())
    session_factory: sessionmaker[Session] = app.state.session_factory

    with session_factory() as session, pytest.raises(IntegrityError):
        session.delete(session.get_one(Model, uuid.UUID(MINILM_ID)))
        session.commit()

    assert len(client.get("/models").json()) == 1
