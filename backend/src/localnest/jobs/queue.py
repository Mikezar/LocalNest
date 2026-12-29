from collections.abc import Collection

from sqlalchemy import select, update
from sqlalchemy.orm import Session

from localnest.db.models import Job, JobKind, JobStatus, utc_now

MAX_ERROR_LENGTH = 1000


def claim_next_job(session: Session, kinds: Collection[JobKind]) -> Job | None:
    """Mark the oldest queued job of the given kinds as running and return it.

    Returns None when nothing is queued, or when the job was claimed by someone
    else between the select and the update.
    """
    job_id = session.scalar(
        select(Job.id)
        .where(Job.status == JobStatus.QUEUED, Job.kind.in_(kinds))
        .order_by(Job.created_at)
        .limit(1)
    )
    if job_id is None:
        return None

    claimed_id = session.scalar(
        update(Job)
        .where(Job.id == job_id, Job.status == JobStatus.QUEUED)
        .values(status=JobStatus.RUNNING, started_at=utc_now())
        .returning(Job.id)
    )
    if claimed_id is None:
        session.rollback()
        return None

    session.commit()
    return session.get(Job, job_id, populate_existing=True)


def requeue_interrupted_jobs(session: Session) -> None:
    """Put jobs left running by a crash or shutdown back in the queue, before the worker starts.

    Scan jobs commit nothing until they finish, and index jobs skip the files they finished.
    """
    session.execute(
        update(Job)
        .where(Job.status == JobStatus.RUNNING)
        .values(status=JobStatus.QUEUED, started_at=None)
    )
    session.commit()


def complete_job(job: Job) -> None:
    """Mark a running job as completed."""
    _ensure_job_running(job)

    job.status = JobStatus.COMPLETED
    job.finished_at = utc_now()


def fail_job(job: Job, error: str) -> None:
    """Mark a running job as failed."""
    _ensure_job_running(job)

    job.status = JobStatus.FAILED
    job.finished_at = utc_now()

    if len(error) > MAX_ERROR_LENGTH:
        error = error[:MAX_ERROR_LENGTH]

    job.error = error


def _ensure_job_running(job: Job) -> None:
    if job.status != JobStatus.RUNNING:
        raise ValueError(f"Job {job.id} must be RUNNING to finish, but it is {job.status}.")
