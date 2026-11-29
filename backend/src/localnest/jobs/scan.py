import logging
import uuid
from collections.abc import Iterable
from itertools import batched
from pathlib import Path

from sqlalchemy import select
from sqlalchemy.orm import Session

from localnest.db.models import (
    DocumentTask,
    DocumentTaskStatus,
    Job,
    JobKind,
    JobStatus,
)
from localnest.documents.discovery import iter_supported_files
from localnest.documents.paths import to_path_key
from localnest.documents.services import (
    LOOKUP_BATCH_SIZE,
    create_documents,
    get_documents_by_keys,
)
from localnest.jobs.models import ScanJobPayload

logger = logging.getLogger(__name__)

ACTIVE_TASK_STATUSES = (DocumentTaskStatus.QUEUED, DocumentTaskStatus.PROCESSING)


def run_scan_job(session: Session, job: Job) -> None:
    """Register the files under the job's path and queue an index job for them."""
    if job.kind != JobKind.SCAN:
        raise ValueError("Job must be of kind SCAN to execute scan.")

    if job.status != JobStatus.RUNNING:
        raise ValueError("Job must be in RUNNING status to execute scan.")

    payload = _parse_payload(job)
    path = Path(payload.path)
    if not path.exists():
        raise FileNotFoundError(f"Path '{path}' no longer exists.")

    files_by_key = {to_path_key(file.path): file for file in iter_supported_files(path)}
    existing = get_documents_by_keys(session, files_by_key.keys())

    new_documents = create_documents(
        session, {key: file for key, file in files_by_key.items() if key not in existing}
    )
    logger.info("Scan job %s found %d files, %d new", job.id, len(files_by_key), len(new_documents))

    # to_index = list(new_documents)
    # for key, document in existing.items():
    #     file = files_by_key[key]
    #     if document.status == DocumentStatus.MISSING or has_changed_on_disk(document, file):
    #         mark_stale(document, file)
    #     if document.status != DocumentStatus.INDEXED:
    #         to_index.append(document)

    # # New documents can't have tasks yet, so only existing ones are checked.
    # already_queued = _ids_with_active_tasks(session, (doc.id for doc in existing.values()))
    # to_index = [doc for doc in to_index if doc.id not in already_queued]

    # logger.info(
    #     "Scan job %s found %d files: %d new, %d to index",
    #     job.id,
    #     len(files_by_key),
    #     len(new_documents),
    #     len(to_index),
    # )

    # if not to_index:
    #     return

    # index_job = Job(
    #     kind=JobKind.INDEX,
    #     status=JobStatus.QUEUED,
    #     payload=dataclasses.asdict(IndexJobPayload(scan_job_id=str(job.id))),
    # )
    # index_job.tasks = [
    #     DocumentTask(document=document, status=DocumentTaskStatus.QUEUED) for document in to_index
    # ]
    # session.add(index_job)

    # logger.info("Scan job %s queued index job with %d tasks", job.id, len(to_index))


def _parse_payload(job: Job) -> ScanJobPayload:
    path = job.payload.get("path")
    if not isinstance(path, str) or not path:
        raise ValueError(f"Scan job {job.id} has an invalid payload: {job.payload!r}")
    return ScanJobPayload(path=path)


def _ids_with_active_tasks(session: Session, document_ids: Iterable[uuid.UUID]) -> set[uuid.UUID]:
    ids: set[uuid.UUID] = set()

    for chunk in batched(document_ids, LOOKUP_BATCH_SIZE, strict=False):
        ids.update(
            session.scalars(
                select(DocumentTask.document_id).where(
                    DocumentTask.document_id.in_(chunk),
                    DocumentTask.status.in_(ACTIVE_TASK_STATUSES),
                )
            )
        )

    return ids
