import uuid
from collections.abc import Iterator
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

from localnest.main import app

MINILM = "sentence-transformers/all-MiniLM-L6-v2"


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
        "embedding_model": MINILM,
        "chunk_max_tokens": 128,
    }
    return {**body, **overrides}


def test_models_lists_the_catalog(client: TestClient) -> None:
    response = client.get("/models")

    assert response.status_code == 200
    models = {model["id"]: model for model in response.json()}
    assert models[MINILM]["dimensions"] == 384
    assert models[MINILM]["max_tokens"] == 256


def test_a_fresh_install_has_one_default_index(client: TestClient) -> None:
    indexes = client.get("/indexes").json()

    assert len(indexes) == 1
    assert indexes[0]["embedding_model"] == MINILM
    assert indexes[0]["chunk_max_tokens"] == 256
    assert indexes[0]["dimension"] == 384


def test_restarting_does_not_seed_the_default_index_again(data_dir: Path) -> None:
    with TestClient(app) as client:
        first = client.get("/indexes").json()
    with TestClient(app) as client:
        second = client.get("/indexes").json()

    assert len(second) == 1
    assert second == first


def test_create_index_takes_the_dimension_from_the_catalog(client: TestClient) -> None:
    response = client.post("/indexes", json=_body())

    assert response.status_code == 201
    created = response.json()
    assert created["name"] == "MiniLM · 128"
    assert created["chunk_max_tokens"] == 128
    assert created["dimension"] == 384
    uuid.UUID(created["id"])
    assert created in client.get("/indexes").json()


def test_indexes_are_listed_newest_first(client: TestClient) -> None:
    client.post("/indexes", json=_body(name="second"))
    client.post("/indexes", json=_body(name="third"))

    names = [index["name"] for index in client.get("/indexes").json()]

    assert names[:2] == ["third", "second"]


def test_create_index_rejects_an_unknown_model(client: TestClient) -> None:
    response = client.post("/indexes", json=_body(embedding_model="no/such-model"))

    assert response.status_code == 400
    assert len(client.get("/indexes").json()) == 1


@pytest.mark.parametrize("chunk_max_tokens", [63, 257])
def test_create_index_rejects_a_chunk_size_outside_the_model_limits(
    client: TestClient, chunk_max_tokens: int
) -> None:
    response = client.post("/indexes", json=_body(chunk_max_tokens=chunk_max_tokens))

    assert response.status_code == 422
    assert len(client.get("/indexes").json()) == 1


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
    assert len(client.get("/indexes").json()) == 2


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
