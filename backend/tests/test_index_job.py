import uuid
from collections.abc import Iterator, Sequence
from pathlib import Path

import pytest
from qdrant_client import QdrantClient
from sqlalchemy import func, select
from sqlalchemy.orm import Session, sessionmaker

from fakes import FakeDocumentProcessor, FakeEmbedder, FakeModelDownloader
from localnest.db.models import (
    Chunk,
    Document,
    DocumentStatus,
    DocumentTask,
    DocumentTaskStatus,
    Index,
    IndexDocument,
    IndexDocumentStatus,
    Job,
    JobKind,
    JobStatus,
    Model,
    utc_now,
)
from localnest.documents.services import delete_documents
from localnest.indexes.schemas import CreateIndexRequest
from localnest.indexes.services import create_index, delete_index
from localnest.indexing.job import IndexJobRunner
from localnest.indexing.models import DocumentProgress, IndexProgress, ModelSpec
from localnest.indexing.services import (
    count_indexes,
    detach_documents,
    get_document_progress,
    get_index_progress,
    queue_in_every_index,
    queue_indexing,
)
from localnest.indexing.vectors import QdrantVectorStore
from localnest.jobs.queue import requeue_interrupted_jobs
from localnest.jobs.scan import run_scan_job
from localnest.jobs.worker import JobWorker


@pytest.fixture
def processor() -> FakeDocumentProcessor:
    return FakeDocumentProcessor()


@pytest.fixture
def embedder() -> FakeEmbedder:
    return FakeEmbedder()


@pytest.fixture
def downloader() -> FakeModelDownloader:
    return FakeModelDownloader()


@pytest.fixture
def vector_store() -> Iterator[QdrantVectorStore]:
    client = QdrantClient(":memory:")
    yield QdrantVectorStore(client)
    client.close()


@pytest.fixture
def worker(
    session_factory: sessionmaker[Session],
    downloader: FakeModelDownloader,
    processor: FakeDocumentProcessor,
    embedder: FakeEmbedder,
    vector_store: QdrantVectorStore,
) -> JobWorker:
    runner = IndexJobRunner(downloader, processor, embedder, vector_store)
    return JobWorker(session_factory, handlers={JobKind.SCAN: run_scan_job, JobKind.INDEX: runner})


@pytest.fixture
def model(session: Session) -> Model:
    model = Model(
        name="test/model",
        revision="abc",
        dimensions=8,
        max_tokens=512,
        languages=["en"],
        license="mit",
        size_bytes=1,
    )
    session.add(model)
    session.commit()
    return model


@pytest.fixture
def library(tmp_path: Path) -> Path:
    root = tmp_path / "library"
    root.mkdir()
    (root / "a.txt").write_text("alpha one\nalpha two\nalpha three\n")
    (root / "b.md").write_text("beta one\nbeta two\n")
    return root


def add_document(session: Session, path: Path) -> Document:
    document = Document(
        name=path.name,
        path_key=str(path).lower(),
        display_path=str(path),
        extension=path.suffix,
        size_bytes=path.stat().st_size if path.exists() else 0,
        status=DocumentStatus.NEW,
        modified_at_disk=utc_now(),
    )
    session.add(document)
    session.commit()
    return document


def new_index(session: Session, model: Model, name: str = "idx") -> Index:
    return create_index(
        session, CreateIndexRequest(name=name, model_id=model.id, chunk_max_tokens=128)
    )


def run_all_jobs(worker: JobWorker) -> None:
    while worker.run_job():
        pass


def chunk_count(session: Session, index_id: uuid.UUID) -> int:
    return (
        session.scalar(select(func.count()).select_from(Chunk).where(Chunk.index_id == index_id))
        or 0
    )


def statuses(session: Session, index_id: uuid.UUID) -> dict[str, IndexDocumentStatus]:
    rows = session.execute(
        select(Document.name, IndexDocument.status)
        .join(IndexDocument)
        .where(IndexDocument.index_id == index_id)
    )
    return {name: status for name, status in rows}


@pytest.fixture
def indexed(session: Session, library: Path, model: Model, worker: JobWorker) -> Index:
    """An index built over a.txt (3 lines) and b.md (2 lines)."""
    add_document(session, library / "a.txt")
    add_document(session, library / "b.md")
    index = new_index(session, model)
    run_all_jobs(worker)
    session.expire_all()
    return index


def test_creating_an_index_queues_a_job_over_the_corpus(
    session: Session, library: Path, model: Model
) -> None:
    add_document(session, library / "a.txt")

    index = new_index(session, model)

    job = session.scalars(select(Job).where(Job.kind == JobKind.INDEX)).one()
    assert job.status == JobStatus.QUEUED
    assert job.payload == {"index_id": str(index.id)}
    assert statuses(session, index.id) == {"a.txt": IndexDocumentStatus.PENDING}


def test_index_job_stores_chunks_and_vectors(
    session: Session, indexed: Index, vector_store: QdrantVectorStore
) -> None:
    assert statuses(session, indexed.id) == {
        "a.txt": IndexDocumentStatus.INDEXED,
        "b.md": IndexDocumentStatus.INDEXED,
    }
    assert chunk_count(session, indexed.id) == 5
    assert vector_store.count(indexed.id) == 5

    row = session.scalars(
        select(IndexDocument).join(Document).where(Document.name == "a.txt")
    ).one()
    assert row.chunk_count == 3
    assert row.indexed_at is not None
    assert row.content_hash is not None
    texts = session.scalars(
        select(Chunk.text).where(Chunk.document_id == row.document_id).order_by(Chunk.ordinal)
    ).all()
    assert texts == ["alpha one", "alpha two", "alpha three"]


def test_the_model_is_downloaded_before_indexing(
    indexed: Index, model: Model, downloader: FakeModelDownloader
) -> None:
    assert [spec.name for spec in downloader.ensured] == [model.name]


def test_chunk_ids_are_the_vector_point_ids(
    session: Session, indexed: Index, vector_store: QdrantVectorStore
) -> None:
    chunk_ids = {str(id) for id in session.scalars(select(Chunk.id))}
    client = vector_store._client
    points, _ = client.scroll(QdrantVectorStore.collection_name(indexed.id), limit=100)

    assert {str(point.id) for point in points} == chunk_ids


def test_two_indexes_over_the_same_corpus_stay_separate(
    session: Session,
    library: Path,
    model: Model,
    worker: JobWorker,
    vector_store: QdrantVectorStore,
) -> None:
    add_document(session, library / "a.txt")
    first = new_index(session, model, "first")
    second = new_index(session, model, "second")

    run_all_jobs(worker)

    for index in (first, second):
        assert chunk_count(session, index.id) == 3
        assert vector_store.count(index.id) == 3


def test_progress_counts_indexed_failed_and_pending_documents(
    session: Session,
    library: Path,
    model: Model,
    worker: JobWorker,
    processor: FakeDocumentProcessor,
) -> None:
    processor.failing.add("a.txt")
    add_document(session, library / "a.txt")
    add_document(session, library / "b.md")
    built = new_index(session, model, "built")
    run_all_jobs(worker)
    queued = new_index(session, model, "queued")
    empty_corpus_index_id = uuid.uuid4()

    progress = get_index_progress(session)

    assert progress[built.id] == IndexProgress(total=2, indexed=1, failed=1)
    assert progress[queued.id] == IndexProgress(total=2, indexed=0, failed=0)
    assert empty_corpus_index_id not in progress


def test_document_progress_counts_indexed_and_failed_indexes(
    session: Session,
    library: Path,
    model: Model,
    worker: JobWorker,
    processor: FakeDocumentProcessor,
) -> None:
    processor.failing.add("a.txt")
    a = add_document(session, library / "a.txt")
    b = add_document(session, library / "b.md")
    new_index(session, model, "built")
    run_all_jobs(worker)
    new_index(session, model, "queued")

    progress = get_document_progress(session)

    assert count_indexes(session) == 2
    assert progress[a.id] == DocumentProgress(indexed=0, failed=1)
    assert progress[b.id] == DocumentProgress(indexed=1, failed=0)


def test_documents_in_no_index_have_no_progress(session: Session, library: Path) -> None:
    document = add_document(session, library / "a.txt")

    assert count_indexes(session) == 0
    assert document.id not in get_document_progress(session)


def test_reindexing_an_unchanged_file_does_nothing(
    session: Session,
    indexed: Index,
    worker: JobWorker,
    processor: FakeDocumentProcessor,
    vector_store: QdrantVectorStore,
) -> None:
    processed_before = len(processor.processed)
    document_ids = list(session.scalars(select(Document.id)))

    queue_indexing(session, indexed.id, document_ids)
    session.commit()
    run_all_jobs(worker)

    assert len(processor.processed) == processed_before
    assert chunk_count(session, indexed.id) == 5
    assert vector_store.count(indexed.id) == 5


def test_reindexing_a_changed_file_replaces_its_chunks(
    session: Session,
    indexed: Index,
    library: Path,
    worker: JobWorker,
    vector_store: QdrantVectorStore,
) -> None:
    (library / "a.txt").write_text("alpha new\n")
    document = session.scalars(select(Document).where(Document.name == "a.txt")).one()

    queue_indexing(session, indexed.id, [document.id])
    session.commit()
    run_all_jobs(worker)

    session.expire_all()
    texts = session.scalars(select(Chunk.text).where(Chunk.document_id == document.id)).all()
    assert texts == ["alpha new"]
    assert chunk_count(session, indexed.id) == 3
    assert vector_store.count(indexed.id) == 3


def test_a_failing_file_is_recorded_and_the_rest_are_indexed(
    session: Session,
    library: Path,
    model: Model,
    worker: JobWorker,
    processor: FakeDocumentProcessor,
) -> None:
    processor.failing.add("a.txt")
    add_document(session, library / "a.txt")
    add_document(session, library / "b.md")
    index = new_index(session, model)

    run_all_jobs(worker)

    session.expire_all()
    assert statuses(session, index.id) == {
        "a.txt": IndexDocumentStatus.FAILED,
        "b.md": IndexDocumentStatus.INDEXED,
    }
    failed = session.scalars(
        select(IndexDocument).where(IndexDocument.status == IndexDocumentStatus.FAILED)
    ).one()
    assert failed.error is not None and "a.txt" in failed.error
    job = session.scalars(select(Job).where(Job.kind == JobKind.INDEX)).one()
    assert job.status == JobStatus.COMPLETED


def test_a_missing_file_is_recorded_as_failed(
    session: Session, library: Path, model: Model, worker: JobWorker
) -> None:
    add_document(session, library / "gone.txt")
    index = new_index(session, model)

    run_all_jobs(worker)

    session.expire_all()
    assert statuses(session, index.id) == {"gone.txt": IndexDocumentStatus.FAILED}


def test_an_embedder_error_fails_the_job_and_keeps_the_file_pending(
    session: Session,
    library: Path,
    model: Model,
    worker: JobWorker,
    embedder: FakeEmbedder,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    def broken(*_: object) -> list[list[float]]:
        raise RuntimeError("out of memory")

    monkeypatch.setattr(embedder, "embed_documents", broken)
    add_document(session, library / "a.txt")
    index = new_index(session, model)

    run_all_jobs(worker)

    session.expire_all()
    job = session.scalars(select(Job).where(Job.kind == JobKind.INDEX)).one()
    assert job.status == JobStatus.FAILED
    assert job.error is not None and "out of memory" in job.error
    assert statuses(session, index.id) == {"a.txt": IndexDocumentStatus.PENDING}


def test_deleting_an_index_removes_its_rows_and_collection(
    session: Session,
    indexed: Index,
    library: Path,
    model: Model,
    worker: JobWorker,
    vector_store: QdrantVectorStore,
) -> None:
    other = new_index(session, model, "other")
    run_all_jobs(worker)

    delete_index(session, vector_store, indexed.id)

    assert session.get(Index, indexed.id) is None
    assert chunk_count(session, indexed.id) == 0
    assert statuses(session, indexed.id) == {}
    assert not vector_store._client.collection_exists(QdrantVectorStore.collection_name(indexed.id))
    assert chunk_count(session, other.id) == 5


def test_a_job_for_a_deleted_index_does_nothing(
    session: Session,
    library: Path,
    model: Model,
    worker: JobWorker,
    vector_store: QdrantVectorStore,
) -> None:
    add_document(session, library / "a.txt")
    index = new_index(session, model)
    delete_index(session, vector_store, index.id)

    run_all_jobs(worker)

    job = session.scalars(select(Job).where(Job.kind == JobKind.INDEX)).one()
    session.refresh(job)
    assert job.status == JobStatus.COMPLETED


def test_scanned_files_are_queued_in_every_index(
    session: Session, library: Path, model: Model, worker: JobWorker
) -> None:
    first = new_index(session, model, "first")
    second = new_index(session, model, "second")
    run_all_jobs(worker)

    session.add(Job(kind=JobKind.SCAN, status=JobStatus.QUEUED, payload={"path": str(library)}))
    session.commit()
    run_all_jobs(worker)

    session.expire_all()
    for index in (first, second):
        assert statuses(session, index.id) == {
            "a.txt": IndexDocumentStatus.INDEXED,
            "b.md": IndexDocumentStatus.INDEXED,
        }


def test_queueing_reuses_a_queued_job(session: Session, library: Path, model: Model) -> None:
    index = new_index(session, model)
    document = add_document(session, library / "a.txt")

    queue_in_every_index(session, [document.id])
    queue_in_every_index(session, [document.id])
    session.commit()

    jobs = session.scalars(select(Job).where(Job.kind == JobKind.INDEX)).all()
    assert len(jobs) == 1
    assert statuses(session, index.id) == {"a.txt": IndexDocumentStatus.PENDING}


def test_interrupted_jobs_are_requeued(session: Session) -> None:
    job = Job(kind=JobKind.INDEX, status=JobStatus.RUNNING, payload={}, started_at=utc_now())
    session.add(job)
    session.commit()

    requeue_interrupted_jobs(session)

    session.refresh(job)
    assert job.status == JobStatus.QUEUED
    assert job.started_at is None


def document_named(session: Session, name: str) -> Document:
    return session.scalars(select(Document).where(Document.name == name)).one()


def test_deleting_documents_removes_their_rows_and_vectors_from_every_index(
    session: Session,
    indexed: Index,
    model: Model,
    worker: JobWorker,
    vector_store: QdrantVectorStore,
) -> None:
    other = new_index(session, model, "other")
    run_all_jobs(worker)
    a = document_named(session, "a.txt")

    delete_documents(session, vector_store, [a.id])

    session.expire_all()
    assert session.get(Document, a.id) is None
    for index in (indexed, other):
        assert statuses(session, index.id) == {"b.md": IndexDocumentStatus.INDEXED}
        assert chunk_count(session, index.id) == 2
        assert vector_store.count(index.id) == 2


def test_detach_documents_returns_only_the_indexes_the_files_were_in(
    session: Session, library: Path, model: Model
) -> None:
    a = add_document(session, library / "a.txt")
    first = new_index(session, model, "first")
    b = add_document(session, library / "b.md")
    # A new index queues the whole corpus, so only "second" has b.md.
    second = new_index(session, model, "second")

    index_ids = detach_documents(session, [b.id])
    session.commit()

    assert index_ids == [second.id]
    assert statuses(session, first.id) == {"a.txt": IndexDocumentStatus.PENDING}
    assert statuses(session, second.id) == {"a.txt": IndexDocumentStatus.PENDING}
    assert session.get(Document, a.id) is not None


def test_deleting_a_document_in_no_index_touches_no_collection(
    session: Session, library: Path, vector_store: QdrantVectorStore
) -> None:
    a = add_document(session, library / "a.txt")

    delete_documents(session, vector_store, [a.id])

    assert session.get(Document, a.id) is None


def test_deleting_unknown_documents_does_nothing(
    session: Session, indexed: Index, vector_store: QdrantVectorStore
) -> None:
    delete_documents(session, vector_store, [uuid.uuid4()])

    session.expire_all()
    assert chunk_count(session, indexed.id) == 5
    assert vector_store.count(indexed.id) == 5


def test_deleting_a_document_removes_its_tasks(
    session: Session, library: Path, vector_store: QdrantVectorStore
) -> None:
    a = add_document(session, library / "a.txt")
    job = Job(kind=JobKind.SCAN, status=JobStatus.COMPLETED, payload={"path": str(library)})
    session.add(job)
    session.flush()
    session.add(DocumentTask(job_id=job.id, document_id=a.id, status=DocumentTaskStatus.SUCCEEDED))
    session.commit()

    delete_documents(session, vector_store, [a.id])

    # The database cascades the task rows itself: foreign keys are on for every connection.
    assert session.scalar(select(func.count()).select_from(DocumentTask)) == 0


def test_a_file_deleted_while_being_built_is_skipped_and_the_job_completes(
    session: Session,
    session_factory: sessionmaker[Session],
    library: Path,
    model: Model,
    worker: JobWorker,
    embedder: FakeEmbedder,
    vector_store: QdrantVectorStore,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    a = add_document(session, library / "a.txt")
    add_document(session, library / "b.md")
    index = new_index(session, model)
    embed = embedder.embed_documents

    def delete_a_while_embedding(spec: ModelSpec, texts: Sequence[str]) -> list[list[float]]:
        # Runs while a.txt is being built: the job has read its row but not saved anything.
        if "alpha one" in texts:
            with session_factory() as other:
                delete_documents(other, vector_store, [a.id])
        return embed(spec, texts)

    monkeypatch.setattr(embedder, "embed_documents", delete_a_while_embedding)

    run_all_jobs(worker)

    session.expire_all()
    job = session.scalars(select(Job).where(Job.kind == JobKind.INDEX)).one()
    assert job.status == JobStatus.COMPLETED
    assert statuses(session, index.id) == {"b.md": IndexDocumentStatus.INDEXED}
    assert chunk_count(session, index.id) == 2
    assert vector_store.count(index.id) == 2


def test_a_changed_file_is_in_sync_once_every_index_has_caught_up(
    session: Session, library: Path, model: Model, worker: JobWorker
) -> None:
    a = add_document(session, library / "a.txt")
    new_index(session, model, "first")
    new_index(session, model, "second")
    run_all_jobs(worker)
    (library / "a.txt").write_text("alpha changed\n")
    a.status = DocumentStatus.STALE
    queue_in_every_index(session, [a.id])
    session.commit()

    assert worker.run_job()
    session.expire_all()
    assert document_named(session, "a.txt").status == DocumentStatus.STALE

    assert worker.run_job()
    session.expire_all()
    assert document_named(session, "a.txt").status == DocumentStatus.NEW


def test_a_touched_but_unchanged_file_is_in_sync_after_its_index_ran(
    session: Session, library: Path, indexed: Index, worker: JobWorker
) -> None:
    a = document_named(session, "a.txt")
    a.status = DocumentStatus.STALE
    queue_in_every_index(session, [a.id])
    session.commit()

    run_all_jobs(worker)
    session.expire_all()

    assert document_named(session, "a.txt").status == DocumentStatus.NEW
    assert statuses(session, indexed.id)["a.txt"] == IndexDocumentStatus.INDEXED


def test_a_changed_file_stays_stale_when_reindexing_fails(
    session: Session,
    library: Path,
    indexed: Index,
    worker: JobWorker,
    processor: FakeDocumentProcessor,
) -> None:
    (library / "a.txt").write_text("alpha changed\n")
    processor.failing.add("a.txt")
    a = document_named(session, "a.txt")
    a.status = DocumentStatus.STALE
    queue_in_every_index(session, [a.id])
    session.commit()

    run_all_jobs(worker)
    session.expire_all()

    assert document_named(session, "a.txt").status == DocumentStatus.STALE
    assert statuses(session, indexed.id)["a.txt"] == IndexDocumentStatus.FAILED


def test_a_new_index_skips_missing_files(session: Session, library: Path, model: Model) -> None:
    add_document(session, library / "a.txt")
    gone = add_document(session, library / "gone.txt")
    gone.status = DocumentStatus.MISSING
    session.commit()

    index = new_index(session, model)

    assert set(statuses(session, index.id)) == {"a.txt"}
