import uuid
from collections.abc import Collection
from dataclasses import asdict
from itertools import batched

from sqlalchemy import delete, func, select
from sqlalchemy.orm import Session

from localnest.db.constants import LOOKUP_BATCH_SIZE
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
)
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
    """Queue every file that is on disk. Missing files are queued once a sync finds them back."""
    present = select(Document.id).where(Document.status != DocumentStatus.MISSING)
    queue_indexing(session, index_id, list(session.scalars(present)))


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


def get_indexed_documents(session: Session, document_id: uuid.UUID) -> list[IndexDocument]:
    """The indexed documents across all indexes for a given document ID."""
    return list(
        session.scalars(
            select(IndexDocument)
            .where(IndexDocument.document_id == document_id)
            .order_by(IndexDocument.indexed_at.desc())
        )
    )


def get_indexed_chunks(
    session: Session, index_id: uuid.UUID, document_id: uuid.UUID
) -> list[Chunk]:
    return list(
        session.scalars(
            select(Chunk)
            .where(Chunk.index_id == index_id, Chunk.document_id == document_id)
            .order_by(Chunk.ordinal)
        )
    )


def detach_documents(session: Session, document_ids: Collection[uuid.UUID]) -> list[uuid.UUID]:
    """Removed metadata and chunks for the given documents.

    Returns the ids of the indexes they were in, so the caller can clean up their vectors
    once the deletion is committed. Does not commit.
    """
    if not document_ids:
        return []

    index_ids = list(
        session.scalars(
            select(IndexDocument.index_id)
            .where(IndexDocument.document_id.in_(document_ids))
            .distinct()
        )
    )
    session.execute(delete(Chunk).where(Chunk.document_id.in_(document_ids)))
    session.execute(delete(IndexDocument).where(IndexDocument.document_id.in_(document_ids)))
    return index_ids


def clear_stale_when_indexed(session: Session, document_id: uuid.UUID) -> None:
    """Mark a changed document in sync once every index has caught up with it.

    A sync marks a document stale when its file changed on disk and queues it in every
    index. The document stays stale while any index still has it pending. When the last
    one finishes, this clears the flag. A failed index does not count as caught up, so
    the document stays stale and keeps its "Changed" badge next to the failure.

    This is the only place the engine writes to a `Document` column. The engine alone
    knows when it has caught up, so the write lives here rather than in a document service.
    """
    pending = session.scalar(
        select(func.count())
        .select_from(IndexDocument)
        .where(
            IndexDocument.document_id == document_id,
            IndexDocument.status == IndexDocumentStatus.PENDING,
        )
    )
    if pending:
        return

    document = session.get(Document, document_id)
    if document is not None and document.status == DocumentStatus.STALE:
        document.reset_status()


def detach_index(session: Session, index_id: uuid.UUID) -> None:
    """Forget everything the index knows about the corpus. Does not commit."""
    session.execute(delete(Chunk).where(Chunk.index_id == index_id))
    session.execute(delete(IndexDocument).where(IndexDocument.index_id == index_id))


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
