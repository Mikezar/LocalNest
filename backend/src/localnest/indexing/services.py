import uuid
from collections.abc import Collection
from dataclasses import asdict
from itertools import batched

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from localnest.db.models import (
    Document,
    Index,
    IndexDocument,
    IndexDocumentStatus,
    Job,
    JobKind,
    JobStatus,
)
from localnest.documents.services import LOOKUP_BATCH_SIZE
from localnest.indexing.models import DocumentProgress, IndexProgress
from localnest.jobs.models import IndexJobPayload


def queue_indexing(
    session: Session, index_id: uuid.UUID, document_ids: Collection[uuid.UUID]
) -> None:
    """Mark the documents as pending in the index, and make sure a job will index them."""
    if not document_ids:
        return

    existing: dict[uuid.UUID, IndexDocument] = {}
    for chunk in batched(document_ids, LOOKUP_BATCH_SIZE, strict=False):
        for found in session.scalars(
            select(IndexDocument).where(
                IndexDocument.index_id == index_id, IndexDocument.document_id.in_(chunk)
            )
        ):
            existing[found.document_id] = found

    for document_id in document_ids:
        row = existing.get(document_id)
        if row is None:
            session.add(
                IndexDocument(
                    index_id=index_id,
                    document_id=document_id,
                    status=IndexDocumentStatus.PENDING,
                )
            )
        else:
            # The content hash stays, so a file that hasn't changed is skipped.
            row.status = IndexDocumentStatus.PENDING
            row.error = None

    _ensure_index_job_queued(session, index_id)


def queue_whole_corpus(session: Session, index_id: uuid.UUID) -> None:
    queue_indexing(session, index_id, list(session.scalars(select(Document.id))))


def queue_in_every_index(session: Session, document_ids: Collection[uuid.UUID]) -> None:
    for index_id in session.scalars(select(Index.id)):
        queue_indexing(session, index_id, document_ids)


def get_index_progress(session: Session) -> dict[uuid.UUID, IndexProgress]:
    """Progress per index. Indexes without documents are missing; use IndexProgress() for them."""
    rows = session.execute(
        select(
            IndexDocument.index_id,
            func.count(),
            func.count().filter(IndexDocument.status == IndexDocumentStatus.INDEXED),
            func.count().filter(IndexDocument.status == IndexDocumentStatus.FAILED),
        ).group_by(IndexDocument.index_id)
    )
    return {
        index_id: IndexProgress(total=total, indexed=indexed, failed=failed)
        for index_id, total, indexed, failed in rows
    }


def get_document_progress(session: Session) -> dict[uuid.UUID, DocumentProgress]:
    """Progress per document. Documents in no index are missing; use DocumentProgress() for them."""
    rows = session.execute(
        select(
            IndexDocument.document_id,
            func.count().filter(IndexDocument.status == IndexDocumentStatus.INDEXED),
            func.count().filter(IndexDocument.status == IndexDocumentStatus.FAILED),
        ).group_by(IndexDocument.document_id)
    )
    return {
        document_id: DocumentProgress(indexed=indexed, failed=failed)
        for document_id, indexed, failed in rows
    }


def count_indexes(session: Session) -> int:
    return session.scalar(select(func.count()).select_from(Index)) or 0


def _ensure_index_job_queued(session: Session, index_id: uuid.UUID) -> None:
    already_queued = session.scalar(
        select(Job.id)
        .where(
            Job.kind == JobKind.INDEX,
            Job.status == JobStatus.QUEUED,
            Job.payload["index_id"].as_string() == str(index_id),
        )
        .limit(1)
    )
    if already_queued is None:
        payload = IndexJobPayload(index_id=str(index_id))
        session.add(Job(kind=JobKind.INDEX, status=JobStatus.QUEUED, payload=asdict(payload)))
