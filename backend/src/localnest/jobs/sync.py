import logging
import uuid
from pathlib import Path

from sqlalchemy.orm import Session

from localnest.db.models import DocumentStatus, Job, JobKind, JobStatus
from localnest.documents.discovery import create_document_file, is_file_supported
from localnest.documents.services import get_documents
from localnest.indexing.services import queue_in_every_index

logger = logging.getLogger(__name__)


def run_sync_job(session: Session, job: Job) -> None:
    """Compare every corpus file with disk, and queue the changed ones in every index."""
    if job.kind != JobKind.SYNC:
        raise ValueError("Job must be of kind SYNC to execute sync.")

    if job.status != JobStatus.RUNNING:
        raise ValueError("Job must be in RUNNING status to execute sync.")

    documents = get_documents(session)
    changed: list[uuid.UUID] = []
    missing = 0

    for document in documents:
        path = Path(document.display_path)
        try:
            file = create_document_file(path) if is_file_supported(path) else None
        except OSError:
            # Locked, or gone between the check and the stat: treat it as missing for now.
            file = None

        if file is None:
            missing += 1
            if document.status != DocumentStatus.MISSING:
                document.mark_missing()
        elif document.changed_on_disk(file.modified_at, file.size_bytes):
            document.mark_stale(file.modified_at, file.size_bytes)
            changed.append(document.id)
        elif document.status == DocumentStatus.MISSING:
            document.reset_status()

    queue_in_every_index(session, changed)
    logger.info(
        "Sync job %s checked %d files: %d changed, %d missing",
        job.id,
        len(documents),
        len(changed),
        missing,
    )
