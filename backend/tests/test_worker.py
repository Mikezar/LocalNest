import time
from collections.abc import Iterator
from pathlib import Path

import pytest
from sqlalchemy import func, select
from sqlalchemy.orm import Session, sessionmaker

from localnest.db.models import Document, DocumentStatus, Job, JobKind, JobStatus, utc_now
from localnest.jobs.scan import run_scan_job
from localnest.jobs.worker import JobWorker

# The worker tests run real scan jobs; index jobs are tested in test_index_job.py.
SCAN_ONLY = {JobKind.SCAN: run_scan_job}


def queue_scan(session_factory: sessionmaker[Session], path: Path) -> Job:
    with session_factory() as session:
        job = Job(kind=JobKind.SCAN, status=JobStatus.QUEUED, payload={"path": str(path)})
        session.add(job)
        session.commit()
        return job


def load_job(session_factory: sessionmaker[Session], job: Job) -> Job:
    with session_factory() as session:
        loaded = session.get(Job, job.id)
        assert loaded is not None
        return loaded


def count_documents(session_factory: sessionmaker[Session]) -> int:
    with session_factory() as session:
        return session.scalar(select(func.count()).select_from(Document)) or 0


@pytest.fixture
def worker(session_factory: sessionmaker[Session]) -> Iterator[JobWorker]:
    worker = JobWorker(session_factory, SCAN_ONLY, poll_interval=0.05)
    yield worker
    worker.stop(timeout=2)


@pytest.fixture
def folder(tmp_path: Path) -> Path:
    folder = tmp_path / "docs"
    folder.mkdir()
    (folder / "a.txt").write_text("a")
    (folder / "b.md").write_text("b")
    return folder


def test_run_job_returns_false_when_nothing_is_queued(worker: JobWorker) -> None:
    assert worker.run_job() is False


def test_run_job_completes_a_scan_job(
    worker: JobWorker, session_factory: sessionmaker[Session], folder: Path
) -> None:
    job = queue_scan(session_factory, folder)

    assert worker.run_job() is True

    finished = load_job(session_factory, job)
    assert finished.status == JobStatus.COMPLETED
    assert finished.started_at is not None
    assert finished.finished_at is not None
    assert finished.error is None
    assert count_documents(session_factory) == 2


def test_failed_job_records_error_and_keeps_no_partial_work(
    worker: JobWorker, session_factory: sessionmaker[Session], tmp_path: Path
) -> None:
    job = queue_scan(session_factory, tmp_path / "gone")

    assert worker.run_job() is True

    failed = load_job(session_factory, job)
    assert failed.status == JobStatus.FAILED
    assert failed.finished_at is not None
    assert failed.error is not None
    assert failed.error.startswith("FileNotFoundError")
    assert "gone" in failed.error


def test_handler_changes_are_rolled_back_when_it_fails(
    session_factory: sessionmaker[Session], folder: Path
) -> None:
    def add_document_then_fail(session: Session, job: Job) -> None:
        session.add(
            Document(
                name="half-done.txt",
                path_key="c:/half-done.txt",
                display_path="C:\\half-done.txt",
                extension=".txt",
                size_bytes=1,
                status=DocumentStatus.NEW,
                modified_at_disk=utc_now(),
            )
        )
        session.flush()
        raise RuntimeError("boom")

    worker = JobWorker(session_factory, {JobKind.SCAN: add_document_then_fail})
    job = queue_scan(session_factory, folder)

    worker.run_job()

    assert load_job(session_factory, job).error == "RuntimeError: boom"
    assert count_documents(session_factory) == 0


def test_one_failure_does_not_stop_the_next_job(
    worker: JobWorker, session_factory: sessionmaker[Session], folder: Path, tmp_path: Path
) -> None:
    bad = queue_scan(session_factory, tmp_path / "gone")
    good = queue_scan(session_factory, folder)

    assert worker.run_job() is True
    assert worker.run_job() is True
    assert worker.run_job() is False

    assert load_job(session_factory, bad).status == JobStatus.FAILED
    assert load_job(session_factory, good).status == JobStatus.COMPLETED


def test_jobs_without_a_handler_are_left_queued(
    worker: JobWorker, session_factory: sessionmaker[Session]
) -> None:
    with session_factory() as session:
        job = Job(kind=JobKind.INDEX, status=JobStatus.QUEUED, payload={})
        session.add(job)
        session.commit()

    assert worker.run_job() is False
    assert load_job(session_factory, job).status == JobStatus.QUEUED


def test_started_worker_processes_jobs_in_the_background(
    worker: JobWorker, session_factory: sessionmaker[Session], folder: Path
) -> None:
    worker.start()
    job = queue_scan(session_factory, folder)

    deadline = time.monotonic() + 5
    while load_job(session_factory, job).status != JobStatus.COMPLETED:
        assert time.monotonic() < deadline, "worker did not pick up the job"
        time.sleep(0.02)


def test_stop_wakes_the_worker_without_waiting_for_the_poll_interval(
    session_factory: sessionmaker[Session],
) -> None:
    worker = JobWorker(session_factory, SCAN_ONLY, poll_interval=30)
    worker.start()

    started = time.monotonic()
    worker.stop(timeout=5)

    assert time.monotonic() - started < 2
    assert worker._thread is not None
    assert not worker._thread.is_alive()


def test_worker_cannot_be_started_twice(worker: JobWorker) -> None:
    worker.start()

    with pytest.raises(RuntimeError):
        worker.start()


def test_stop_without_start_does_nothing(worker: JobWorker) -> None:
    worker.stop()
