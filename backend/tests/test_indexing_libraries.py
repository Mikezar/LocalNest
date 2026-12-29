"""The real Docling and sentence-transformers seams. Slow: run with `pytest -m slow`.

The first run downloads MiniLM (about 90 MB) into .pytest_cache; later runs work offline.
"""

import math
from pathlib import Path

import pytest

from localnest.embedding_models import hub
from localnest.indexing.downloads import HubModelDownloader
from localnest.indexing.embedding import SentenceTransformerEmbedder
from localnest.indexing.errors import EmbeddingDimensionMismatchError
from localnest.indexing.models import ChunkingSpec, ModelSpec
from localnest.indexing.processing import DoclingProcessor

pytestmark = pytest.mark.slow

MINILM = ModelSpec(
    name="sentence-transformers/all-MiniLM-L6-v2",
    revision="1110a243fdf4706b3f48f1d95db1a4f5529b4d41",
    dimensions=384,
)
CHUNKING = ChunkingSpec(model_name=MINILM.name, model_revision=MINILM.revision, max_tokens=64)


@pytest.fixture(scope="session")
def models_dir(request: pytest.FixtureRequest) -> Path:
    models_dir = request.config.cache.mkdir("localnest-models")
    HubModelDownloader(models_dir).ensure_downloaded(MINILM)
    return models_dir


@pytest.fixture(scope="session")
def embedder(models_dir: Path) -> SentenceTransformerEmbedder:
    return SentenceTransformerEmbedder(models_dir)


@pytest.fixture(scope="session")
def processor(models_dir: Path) -> DoclingProcessor:
    return DoclingProcessor(models_dir)


def test_embeddings_are_normalised_and_have_the_model_dimensions(
    embedder: SentenceTransformerEmbedder,
) -> None:
    vectors = embedder.embed_documents(MINILM, ["The cat sat on the mat.", "Tax return 2024"])

    assert len(vectors) == 2
    for vector in vectors:
        assert len(vector) == 384
        assert math.isclose(math.hypot(*vector), 1.0, rel_tol=1e-4)


def test_similar_texts_are_closer(embedder: SentenceTransformerEmbedder) -> None:
    query = embedder.embed_query(MINILM, "a kitten resting on a rug")
    cat, tax = embedder.embed_documents(MINILM, ["The cat sat on the mat.", "Tax return 2024"])

    def similarity(a: list[float], b: list[float]) -> float:
        return sum(x * y for x, y in zip(a, b, strict=True))

    assert similarity(query, cat) > similarity(query, tax)


def test_a_downloaded_model_is_not_downloaded_again(
    models_dir: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    def fail(*_: object) -> None:
        raise AssertionError("downloaded again")

    monkeypatch.setattr(hub, "download_model", fail)

    assert hub.is_model_downloaded(MINILM.name, MINILM.revision, models_dir)
    HubModelDownloader(models_dir).ensure_downloaded(MINILM)


def test_a_model_that_was_never_downloaded_is_reported_missing(tmp_path: Path) -> None:
    assert not hub.is_model_downloaded(MINILM.name, MINILM.revision, tmp_path)


def test_wrong_dimensions_are_rejected(models_dir: Path) -> None:
    wrong = ModelSpec(name=MINILM.name, revision=MINILM.revision, dimensions=768)

    with pytest.raises(EmbeddingDimensionMismatchError):
        SentenceTransformerEmbedder(models_dir).embed_query(wrong, "hello")


def test_markdown_chunks_carry_their_headings(processor: DoclingProcessor, tmp_path: Path) -> None:
    path = tmp_path / "guide.md"
    path.write_text(
        "# Install\n\nRun the installer.\n\n## Windows\n\nDouble-click setup.exe and follow it.\n"
    )

    chunks = processor.process(path, CHUNKING)

    windows = [chunk for chunk in chunks if "setup.exe" in chunk.text]
    assert len(windows) == 1
    assert "Windows" in windows[0].headings
    assert "Windows" in windows[0].contextualized_text


def test_plain_text_is_chunked(processor: DoclingProcessor, tmp_path: Path) -> None:
    path = tmp_path / "notes.txt"
    path.write_text("\n\n".join(f"Paragraph {i} talks about topic {i}." * 5 for i in range(10)))

    chunks = processor.process(path, CHUNKING)

    assert len(chunks) > 1
    assert "Paragraph 0" in chunks[0].text
