import os
from pathlib import Path

import pytest
from sqlalchemy import func, select, update
from sqlalchemy.orm import Session

from localnest.db.models import (
    Chunk,
    Document,
    DocumentStatus,
    Index,
    IndexDocument,
    IndexDocumentStatus,
    Job,
    JobKind,
    JobStatus,
    Model,
)
from localnest.indexes.schemas import CreateIndexRequest
from localnest.indexes.services import create_index
from localnest.jobs.scan import run_scan_job
from localnest.jobs.sync import run_sync_job


def running_job(session: Session, kind: JobKind, payload: dict[str, object]) -> Job:
    job = Job(kind=kind, status=JobStatus.RUNNING, payload=payload)
    session.add(job)
    session.commit()
    return job


def sync(session: Session) -> None:
    run_sync_job(session, running_job(session, JobKind.SYNC, {}))
    session.commit()
    session.expire_all()


def document_named(session: Session, name: str) -> Document:
    return session.scalars(select(Document).where(Document.name == name)).one()


def index_statuses(session: Session, document: Document) -> list[IndexDocumentStatus]:
    return list(
        session.scalars(
            select(IndexDocument.status).where(IndexDocument.document_id == document.id)
        )
    )


def queued_index_jobs(session: Session) -> int:
    return (
        session.scalar(
            select(func.count())
            .select_from(Job)
            .where(Job.kind == JobKind.INDEX, Job.status == JobStatus.QUEUED)
        )
        or 0
    )


@pytest.fixture
def library(tmp_path: Path) -> Path:
    root = tmp_path / "library"
    root.mkdir()
    (root / "a.txt").write_text("alpha")
    (root / "b.md").write_text("beta")
    return root


@pytest.fixture
def corpus(session: Session, library: Path) -> Path:
    """a.txt and b.md added to the corpus."""
    run_scan_job(session, running_job(session, JobKind.SCAN, {"path": str(library)}))
    session.commit()
    return library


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
def indexed(session: Session, corpus: Path, model: Model) -> list[Index]:
    """Two indexes that have finished building over the corpus, with one chunk per file."""
    indexes = [
        create_index(
            session, CreateIndexRequest(name=name, model_id=model.id, chunk_max_tokens=128)
        )
        for name in ("first", "second")
    ]
    session.execute(update(IndexDocument).values(status=IndexDocumentStatus.INDEXED))
    session.execute(update(Job).values(status=JobStatus.COMPLETED))
    for index in indexes:
        for document in session.scalars(select(Document)):
            session.add(
                Chunk(
                    index_id=index.id,
                    document_id=document.id,
                    ordinal=0,
                    text="x",
                    contextualized_text="x",
                    headings=[],
                )
            )
    session.commit()
    return indexes


def test_a_changed_file_is_marked_stale_and_queued_in_every_index(
    session: Session, corpus: Path, indexed: list[Index]
) -> None:
    (corpus / "a.txt").write_text("alpha, now longer")

    sync(session)

    a = document_named(session, "a.txt")
    assert a.status == DocumentStatus.STALE
    assert a.size_bytes == len("alpha, now longer")
    assert index_statuses(session, a) == [IndexDocumentStatus.PENDING] * 2
    b = document_named(session, "b.md")
    assert b.status == DocumentStatus.NEW
    assert index_statuses(session, b) == [IndexDocumentStatus.INDEXED] * 2
    assert queued_index_jobs(session) == 2


def test_a_touched_file_with_a_new_modified_time_is_queued(
    session: Session, corpus: Path, indexed: list[Index]
) -> None:
    path = corpus / "a.txt"
    later = path.stat().st_mtime + 60
    os.utime(path, (later, later))

    sync(session)

    a = document_named(session, "a.txt")
    assert a.status == DocumentStatus.STALE
    assert a.modified_at_disk.timestamp() == pytest.approx(later)
    assert index_statuses(session, a) == [IndexDocumentStatus.PENDING] * 2


def test_a_deleted_file_is_marked_missing_and_keeps_its_rows(
    session: Session, corpus: Path, indexed: list[Index]
) -> None:
    (corpus / "a.txt").unlink()

    sync(session)

    a = document_named(session, "a.txt")
    assert a.status == DocumentStatus.MISSING
    assert index_statuses(session, a) == [IndexDocumentStatus.INDEXED] * 2
    chunks = session.scalar(
        select(func.count()).select_from(Chunk).where(Chunk.document_id == a.id)
    )
    assert chunks == 2
    assert queued_index_jobs(session) == 0


def test_a_file_that_is_back_unchanged_is_in_sync_again(
    session: Session, corpus: Path, indexed: list[Index]
) -> None:
    a = document_named(session, "a.txt")
    a.status = DocumentStatus.MISSING
    session.commit()

    sync(session)

    a = document_named(session, "a.txt")
    assert a.status == DocumentStatus.NEW
    assert index_statuses(session, a) == [IndexDocumentStatus.INDEXED] * 2
    assert queued_index_jobs(session) == 0


def test_a_file_that_is_back_and_changed_is_stale_and_queued(
    session: Session, corpus: Path, indexed: list[Index]
) -> None:
    a = document_named(session, "a.txt")
    a.status = DocumentStatus.MISSING
    session.commit()
    (corpus / "a.txt").write_text("alpha, rewritten while away")

    sync(session)

    a = document_named(session, "a.txt")
    assert a.status == DocumentStatus.STALE
    assert index_statuses(session, a) == [IndexDocumentStatus.PENDING] * 2


def test_an_unchanged_corpus_is_left_alone(
    session: Session, corpus: Path, indexed: list[Index]
) -> None:
    sync(session)

    for name in ("a.txt", "b.md"):
        document = document_named(session, name)
        assert document.status == DocumentStatus.NEW
        assert index_statuses(session, document) == [IndexDocumentStatus.INDEXED] * 2
    assert queued_index_jobs(session) == 0


def test_sync_of_an_empty_corpus_does_nothing(session: Session) -> None:
    sync(session)

    assert session.scalar(select(func.count()).select_from(Document)) == 0


def test_sync_rejects_wrong_kind_or_status(session: Session) -> None:
    scan_job = running_job(session, JobKind.SCAN, {})
    queued_job = Job(kind=JobKind.SYNC, status=JobStatus.QUEUED, payload={})
    session.add(queued_job)
    session.commit()

    with pytest.raises(ValueError, match="SYNC"):
        run_sync_job(session, scan_job)
    with pytest.raises(ValueError, match="RUNNING"):
        run_sync_job(session, queued_job)
