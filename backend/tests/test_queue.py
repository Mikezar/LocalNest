from datetime import timedelta

import pytest
from sqlalchemy.orm import Session

from localnest.db.models import Job, JobKind, JobStatus, utc_now
from localnest.jobs.queue import MAX_ERROR_LENGTH, claim_next_job, complete_job, fail_job


def add_job(
    session: Session,
    kind: JobKind = JobKind.SCAN,
    status: JobStatus = JobStatus.QUEUED,
    age_seconds: int = 0,
) -> Job:
    job = Job(
        kind=kind,
        status=status,
        payload={},
        created_at=utc_now() - timedelta(seconds=age_seconds),
    )
    session.add(job)
    session.commit()
    return job


def test_claim_returns_none_when_queue_is_empty(session: Session) -> None:
    assert claim_next_job(session, {JobKind.SCAN}) is None


def test_claim_takes_oldest_job_first_and_marks_it_running(session: Session) -> None:
    newer = add_job(session, age_seconds=0)
    older = add_job(session, age_seconds=10)

    first = claim_next_job(session, {JobKind.SCAN})
    second = claim_next_job(session, {JobKind.SCAN})

    assert first is not None and first.id == older.id
    assert second is not None and second.id == newer.id
    assert first.status == JobStatus.RUNNING
    assert first.started_at is not None
    assert claim_next_job(session, {JobKind.SCAN}) is None


def test_claim_only_takes_requested_kinds(session: Session) -> None:
    add_job(session, kind=JobKind.INDEX)

    assert claim_next_job(session, {JobKind.SCAN}) is None
    assert claim_next_job(session, {JobKind.INDEX}) is not None


@pytest.mark.parametrize("status", [JobStatus.RUNNING, JobStatus.COMPLETED, JobStatus.FAILED])
def test_claim_ignores_jobs_that_are_not_queued(session: Session, status: JobStatus) -> None:
    add_job(session, status=status)

    assert claim_next_job(session, {JobKind.SCAN}) is None


def test_complete_job_sets_status_and_finish_time(session: Session) -> None:
    job = add_job(session, status=JobStatus.RUNNING)

    complete_job(job)

    assert job.status == JobStatus.COMPLETED
    assert job.finished_at is not None
    assert job.error is None


def test_fail_job_sets_status_and_truncates_error(session: Session) -> None:
    job = add_job(session, status=JobStatus.RUNNING)

    fail_job(job, "x" * (MAX_ERROR_LENGTH + 50))

    assert job.status == JobStatus.FAILED
    assert job.finished_at is not None
    assert job.error == "x" * MAX_ERROR_LENGTH


@pytest.mark.parametrize("status", [JobStatus.QUEUED, JobStatus.COMPLETED, JobStatus.FAILED])
def test_finishing_a_job_that_is_not_running_raises(session: Session, status: JobStatus) -> None:
    job = add_job(session, status=status)

    with pytest.raises(ValueError):
        complete_job(job)
    with pytest.raises(ValueError):
        fail_job(job, "boom")
