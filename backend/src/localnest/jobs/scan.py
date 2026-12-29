import logging
from pathlib import Path

from sqlalchemy.orm import Session

from localnest.db.models import Job, JobKind, JobStatus
from localnest.documents.discovery import iter_supported_files
from localnest.documents.paths import to_path_key
from localnest.documents.services import create_documents, get_documents_by_keys
from localnest.indexing.services import queue_in_every_index
from localnest.jobs.models import ScanJobPayload

logger = logging.getLogger(__name__)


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

    session.flush()
    queue_in_every_index(session, [document.id for document in new_documents])


def _parse_payload(job: Job) -> ScanJobPayload:
    path = job.payload.get("path")
    if not isinstance(path, str) or not path:
        raise ValueError(f"Scan job {job.id} has an invalid payload: {job.payload!r}")
    return ScanJobPayload(path=path)
