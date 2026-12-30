import dataclasses
import logging
import uuid
from pathlib import Path

from sqlalchemy import select
from sqlalchemy.orm import Session

from localnest.db.models import Job, JobKind, JobStatus
from localnest.documents.discovery import (
    is_directory_supported,
    is_file_supported,
)
from localnest.jobs.models import ScanJobPayload, SyncJobPayload

logger = logging.getLogger(__name__)


def get_jobs(session: Session) -> list[Job]:
    return list(session.scalars(select(Job).order_by(Job.created_at.desc())))


def get_job(session: Session, job_id: uuid.UUID) -> Job | None:
    return session.get(Job, job_id)


def create_scan_job(session: Session, path: Path) -> Job:
    if not path.exists():
        raise FileNotFoundError(f"Path '{path}' does not exist.")

    if path.is_file() and not is_file_supported(path):
        raise ValueError(f"File '{path}' is not supported.")
    elif path.is_dir() and not is_directory_supported(path):
        raise ValueError(f"Directory '{path}' is not supported.")

    payload = ScanJobPayload(path=str(path.resolve()))
    job = Job(kind=JobKind.SCAN, status=JobStatus.QUEUED, payload=dataclasses.asdict(payload))

    session.add(job)
    session.commit()

    logger.info("Created scan job with ID %s for path %s", job.id, path)

    return job


def create_sync_job(session: Session) -> Job:
    """Queue a sync of the corpus with disk. A sync that is still queued is reused."""
    queued = session.scalar(
        select(Job).where(Job.kind == JobKind.SYNC, Job.status == JobStatus.QUEUED).limit(1)
    )
    if queued is not None:
        return queued

    job = Job(
        kind=JobKind.SYNC, status=JobStatus.QUEUED, payload=dataclasses.asdict(SyncJobPayload())
    )
    session.add(job)
    session.commit()

    logger.info("Created sync job with ID %s", job.id)

    return job
