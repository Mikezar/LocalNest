import dataclasses
import uuid
from collections.abc import Iterator
from pathlib import Path
from types import SimpleNamespace
from typing import Any, cast

import pytest
from fastapi.testclient import TestClient
from huggingface_hub.hf_api import ModelInfo, SafeTensorsInfo

from localnest.embedding_models import hub
from localnest.embedding_models.errors import HubModelNotFoundError, HubUnavailableError
from localnest.embedding_models.hub import HubSearchResult
from localnest.embedding_models.suitability import ModelFacts, validate
from localnest.main import app

MINILM = "sentence-transformers/all-MiniLM-L6-v2"
MINILM_ID = "c8a592b8-72c3-42a2-9a8f-03b80228398a"
E5 = "intfloat/multilingual-e5-small"

E5_FACTS = ModelFacts(
    name=E5,
    revision="614241f6",
    library_name="sentence-transformers",
    pipeline_tag="sentence-similarity",
    license="mit",
    gated=False,
    custom_code=False,
    size_bytes=470_641_600,
    dimensions=384,
    max_tokens=512,
    languages=["en", "nl", "ru"],
    query_prefix="query: ",
    document_prefix="passage: ",
)


class FakeHub:
    """Stands in for the Hugging Face Hub, so these tests never use the network."""

    def __init__(self) -> None:
        self.facts: dict[str, ModelFacts] = {E5.lower(): E5_FACTS}
        self.results: list[HubSearchResult] = []
        self.unavailable = False
        self.searches: list[tuple[str | None, str | None, int]] = []

    def fetch_model_facts(self, name: str) -> ModelFacts:
        if self.unavailable:
            raise HubUnavailableError()
        if name.lower() not in self.facts:
            raise HubModelNotFoundError(name)
        return self.facts[name.lower()]

    def search_models(
        self, query: str | None, language: str | None, limit: int
    ) -> list[HubSearchResult]:
        if self.unavailable:
            raise HubUnavailableError()
        self.searches.append((query, language, limit))
        return self.results


@pytest.fixture
def fake_hub(monkeypatch: pytest.MonkeyPatch) -> FakeHub:
    fake = FakeHub()
    monkeypatch.setattr(hub, "fetch_model_facts", fake.fetch_model_facts)
    monkeypatch.setattr(hub, "search_models", fake.search_models)
    return fake


@pytest.fixture
def client(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch, fake_hub: FakeHub
) -> Iterator[TestClient]:
    monkeypatch.setenv("LOCALNEST_DATA_DIR", str(tmp_path / "data"))
    monkeypatch.setenv("LOCALNEST_WORKER_ENABLED", "false")
    with TestClient(app) as client:
        yield client


def _add_e5(client: TestClient, **overrides: Any) -> dict[str, Any]:
    response = client.post("/models", json={"name": E5, **overrides})
    assert response.status_code == 201, response.text
    created: dict[str, Any] = response.json()
    return created


def _create_index(client: TestClient, model_id: str, name: str = "idx") -> dict[str, Any]:
    response = client.post(
        "/indexes", json={"name": name, "model_id": model_id, "chunk_max_tokens": 128}
    )
    assert response.status_code == 201, response.text
    created: dict[str, Any] = response.json()
    return created


# --- GET /models ---------------------------------------------------------------------------


def test_a_fresh_install_has_only_the_built_in_model(client: TestClient) -> None:
    models = client.get("/models").json()

    assert len(models) == 1
    minilm = models[0]
    assert minilm["id"] == MINILM_ID
    assert minilm["name"] == MINILM
    assert minilm["display_name"] == "all-MiniLM-L6-v2"
    assert (minilm["dimensions"], minilm["max_tokens"]) == (384, 256)
    assert minilm["license"] == "apache-2.0"
    assert minilm["revision"] == "1110a243fdf4706b3f48f1d95db1a4f5529b4d41"
    assert minilm["is_builtin"] is True
    assert minilm["index_count"] == 0


def test_models_count_the_indexes_using_them(client: TestClient) -> None:
    _create_index(client, MINILM_ID, "one")
    _create_index(client, MINILM_ID, "two")

    [minilm] = client.get("/models").json()

    assert minilm["index_count"] == 2


def test_built_in_models_come_first(client: TestClient) -> None:
    _add_e5(client)

    names = [model["name"] for model in client.get("/models").json()]

    assert names == [MINILM, E5]


# --- GET /models/search --------------------------------------------------------------------


def test_search_returns_hub_results_marked_when_already_added(
    client: TestClient, fake_hub: FakeHub
) -> None:
    fake_hub.results = [
        HubSearchResult(E5, 1000, 50, "mit", ["nl"], 236_000_000, 118_000_000),
        HubSearchResult("BAAI/bge-small-en-v1.5", 900, 40, "mit", ["en"], 0, None),
    ]
    _add_e5(client)

    response = client.get("/models/search", params={"q": "e5", "language": "nl", "limit": 5})

    assert response.status_code == 200
    results = response.json()
    assert [(r["name"], r["already_added"]) for r in results] == [
        (E5, True),
        ("BAAI/bge-small-en-v1.5", False),
    ]
    assert results[0]["display_name"] == "multilingual-e5-small"
    assert results[0]["size_bytes"] == 236_000_000
    assert results[0]["parameters"] == 118_000_000
    assert fake_hub.searches == [("e5", "nl", 5)]


def test_search_works_without_a_query(client: TestClient, fake_hub: FakeHub) -> None:
    assert client.get("/models/search").status_code == 200
    assert fake_hub.searches == [(None, None, 20)]


@pytest.mark.parametrize(
    "params",
    [{"q": "e"}, {"language": "dutch"}, {"language": "NL"}, {"limit": 0}, {"limit": 51}],
)
def test_search_rejects_invalid_parameters(client: TestClient, params: dict[str, Any]) -> None:
    assert client.get("/models/search", params=params).status_code == 422


def test_search_reports_an_unreachable_hub(client: TestClient, fake_hub: FakeHub) -> None:
    fake_hub.unavailable = True

    response = client.get("/models/search")

    assert response.status_code == 503
    assert "can't be reached" in response.json()["detail"]


# --- POST /models --------------------------------------------------------------------------


def test_add_model_stores_its_facts(client: TestClient) -> None:
    created = _add_e5(client)

    uuid.UUID(created["id"])
    assert created["name"] == E5
    assert (created["dimensions"], created["max_tokens"]) == (384, 512)
    assert created["languages"] == ["en", "nl", "ru"]
    assert created["license"] == "mit"
    assert created["size_bytes"] == 470_641_600
    assert created["revision"] == "614241f6"
    assert (created["query_prefix"], created["document_prefix"]) == ("query: ", "passage: ")
    assert created["is_builtin"] is False
    assert created["index_count"] == 0
    assert created in client.get("/models").json()


def test_add_model_uses_the_canonical_name(client: TestClient) -> None:
    created = _add_e5(client, name="INTFLOAT/Multilingual-E5-Small")

    assert created["name"] == E5


def test_add_model_takes_prefix_overrides(client: TestClient) -> None:
    created = _add_e5(client, query_prefix="search: ", document_prefix="doc: ")

    assert (created["query_prefix"], created["document_prefix"]) == ("search: ", "doc: ")


def test_add_model_rejects_a_model_added_before(client: TestClient) -> None:
    _add_e5(client)

    response = client.post("/models", json={"name": E5.upper()})

    assert response.status_code == 409
    assert len(client.get("/models").json()) == 2


def test_add_model_rejects_the_built_in_model(client: TestClient, fake_hub: FakeHub) -> None:
    fake_hub.facts[MINILM.lower()] = dataclasses.replace(E5_FACTS, name=MINILM)

    assert client.post("/models", json={"name": MINILM}).status_code == 409


def test_add_model_rejects_an_unsuitable_model_with_the_reasons(
    client: TestClient, fake_hub: FakeHub
) -> None:
    name = "someone/non-commercial"
    fake_hub.facts[name] = dataclasses.replace(
        E5_FACTS, name=name, license="cc-by-nc-4.0", custom_code=True
    )

    response = client.post("/models", json={"name": name})

    assert response.status_code == 422
    detail = response.json()["detail"]
    assert "cc-by-nc-4.0" in detail
    assert "runs its own code" in detail
    assert len(client.get("/models").json()) == 1


def test_add_model_rejects_a_name_hugging_face_does_not_know(client: TestClient) -> None:
    response = client.post("/models", json={"name": "no-such/model"})

    assert response.status_code == 400
    assert "no-such/model" in response.json()["detail"]


def test_add_model_reports_an_unreachable_hub(client: TestClient, fake_hub: FakeHub) -> None:
    fake_hub.unavailable = True

    assert client.post("/models", json={"name": E5}).status_code == 503


def test_an_added_model_can_be_used_for_an_index(client: TestClient) -> None:
    model = _add_e5(client)

    index = _create_index(client, model["id"])

    assert index["embedding_model"] == E5
    assert index["dimension"] == 384


# --- DELETE /models/{id} -------------------------------------------------------------------


def test_delete_model_removes_an_unused_model(client: TestClient) -> None:
    model = _add_e5(client)

    response = client.delete(f"/models/{model['id']}")

    assert response.status_code == 204
    assert [m["name"] for m in client.get("/models").json()] == [MINILM]


def test_delete_model_refuses_the_built_in_model(client: TestClient) -> None:
    response = client.delete(f"/models/{MINILM_ID}")

    assert response.status_code == 409
    assert "built in" in response.json()["detail"]


def test_delete_model_refuses_a_model_in_use(client: TestClient) -> None:
    model = _add_e5(client)
    _create_index(client, model["id"])

    response = client.delete(f"/models/{model['id']}")

    assert response.status_code == 409
    assert "used by 1 index" in response.json()["detail"]


def test_delete_unknown_model_returns_404(client: TestClient) -> None:
    assert client.delete(f"/models/{uuid.uuid4()}").status_code == 404


# --- suitability rules ---------------------------------------------------------------------


def test_a_suitable_model_has_no_problems() -> None:
    assert validate(E5_FACTS) == []


@pytest.mark.parametrize(
    ("change", "expected"),
    [
        ({"library_name": "transformers"}, "not a sentence-transformers model"),
        ({"pipeline_tag": "text-ranking"}, "does not produce embeddings"),
        ({"license": "cc-by-nc-4.0"}, "cc-by-nc-4.0"),
        ({"license": None}, "none given"),
        ({"gated": True}, "accepting terms"),
        ({"custom_code": True}, "runs its own code"),
        ({"size_bytes": 3_000_000_000}, "too large"),
        ({"dimensions": 0}, "doesn't give its vector size"),
        ({"max_tokens": 32}, "only 32 tokens"),
    ],
)
def test_each_rule_explains_itself(change: dict[str, Any], expected: str) -> None:
    found = validate(dataclasses.replace(E5_FACTS, **change))

    assert len(found) == 1
    assert expected in found[0]


# --- prompts and vector size from the configuration ----------------------------------------


def test_declared_prompts_win_over_known_families() -> None:
    declared = {"prompts": {"query": "q: ", "passage": "p: "}}

    assert hub._prompts(E5, declared) == ("q: ", "p: ")


def test_known_families_fill_in_missing_prompts() -> None:
    assert hub._prompts(E5, None) == ("query: ", "passage: ")
    assert hub._prompts("intfloat/e5-base-v2", {"prompts": {}}) == ("query: ", "passage: ")


def test_unknown_models_get_no_prompts() -> None:
    assert hub._prompts(MINILM, None) == (None, None)


# _shape only uses the repo id and the pinned revision.
REPO = cast(ModelInfo, SimpleNamespace(id="org/model", sha="abc123"))


class FakeRepo:
    """The model repo's JSON files by name, served in place of downloads."""

    def __init__(self) -> None:
        self.files: dict[str, Any] = {}
        self.reads: list[tuple[str, str | None, str]] = []

    def read_json(self, name: str, revision: str | None, filename: str) -> dict[str, Any] | None:
        self.reads.append((name, revision, filename))
        found: dict[str, Any] | None = self.files.get(filename)
        return found


@pytest.fixture
def repo(monkeypatch: pytest.MonkeyPatch) -> FakeRepo:
    fake = FakeRepo()
    monkeypatch.setattr(hub, "_read_json", fake.read_json)
    return fake


def test_vector_size_comes_from_pooling(repo: FakeRepo) -> None:
    repo.files["sentence_bert_config.json"] = {"max_seq_length": 512}
    repo.files["modules.json"] = {
        "items": [
            {"type": "sentence_transformers.models.Transformer", "path": ""},
            {"type": "sentence_transformers.models.Pooling", "path": "1_Pooling"},
            {"type": "sentence_transformers.models.Normalize", "path": "2_Normalize"},
        ]
    }
    repo.files["1_Pooling/config.json"] = {"word_embedding_dimension": 384}

    assert hub._shape(REPO) == (384, 512)


def test_a_dense_layer_after_pooling_sets_the_vector_size(repo: FakeRepo) -> None:
    repo.files["sentence_bert_config.json"] = {"max_seq_length": 256}
    repo.files["modules.json"] = {
        "items": [
            {"type": "sentence_transformers.models.Pooling", "path": "1_Pooling"},
            {"type": "sentence_transformers.models.Dense", "path": "2_Dense"},
        ]
    }
    repo.files["1_Pooling/config.json"] = {"word_embedding_dimension": 768}
    repo.files["2_Dense/config.json"] = {"out_features": 512}

    assert hub._shape(REPO) == (512, 256)


def test_missing_configuration_gives_zeros(repo: FakeRepo) -> None:
    assert hub._shape(REPO) == (0, 0)


def test_configuration_is_read_at_the_pinned_revision(repo: FakeRepo) -> None:
    hub._shape(REPO)

    assert {(name, revision) for name, revision, _ in repo.reads} == {("org/model", "abc123")}


def test_size_is_the_parameter_count_times_the_bytes_per_type() -> None:
    info = SafeTensorsInfo(parameters={"F32": 117_653_760, "I64": 512}, total=117_654_272)

    assert hub._calculate_size(info) == 117_653_760 * 4 + 512 * 8


@pytest.mark.parametrize(
    ("parameters", "expected"),
    [
        ({"F16": 1_000}, 2_000),
        ({"BF16": 1_000}, 2_000),
        ({"I8": 1_000, "U8": 1_000}, 2_000),
        ({"F32": 10, "F16": 10, "I8": 10}, 70),
        ({}, 0),
    ],
)
def test_each_data_type_has_its_own_size(parameters: dict[str, int], expected: int) -> None:
    info = SafeTensorsInfo(parameters=parameters, total=sum(parameters.values()))

    assert hub._calculate_size(info) == expected
