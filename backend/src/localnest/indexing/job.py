import hashlib
import logging
import uuid
from pathlib import Path

from sqlalchemy import ColumnElement, delete, select
from sqlalchemy.orm import Session

from localnest.db.models import (
    Chunk,
    Document,
    Index,
    IndexDocument,
    IndexDocumentStatus,
    Job,
    JobKind,
    JobStatus,
    utc_now,
)
from localnest.indexing.downloads import ModelDownloader
from localnest.indexing.embedding import Embedder
from localnest.indexing.errors import DocumentProcessingError
from localnest.indexing.models import (
    Failed,
    FileResult,
    Indexed,
    IndexSettings,
    PendingFile,
    Unchanged,
    VectorPoint,
)
from localnest.indexing.processing import DocumentProcessor
from localnest.indexing.services import clear_stale_when_indexed
from localnest.indexing.vectors import VectorStore
from localnest.jobs.queue import MAX_ERROR_LENGTH

logger = logging.getLogger(__name__)


class IndexJobRunner:
    """Runs the indexing process for the pending documents of the job's index."""

    def __init__(
        self,
        downloader: ModelDownloader,
        processor: DocumentProcessor,
        embedder: Embedder,
        vector_store: VectorStore,
    ) -> None:
        self._downloader = downloader
        self._processor = processor
        self._embedder = embedder
        self._vector_store = vector_store

    def __call__(self, session: Session, job: Job) -> None:
        if job.kind != JobKind.INDEX:
            raise ValueError("Job must be of kind INDEX to run indexing.")
        if job.status != JobStatus.RUNNING:
            raise ValueError("Job must be in RUNNING status to run indexing.")

        settings = _read_settings(session, _parse_index_id(job))
        if settings is None:
            logger.info("Index job %s has nothing to do: its index was deleted", job.id)
            return

        self._vector_store.create_collection(settings.index_id, settings.model.dimensions)

        self._downloader.ensure_downloaded(settings.model)

        indexed = failed = 0
        while (file := _read_next_file(session, settings.index_id)) is not None:
            result = self._build(file, settings)
            replaced_chunk_ids = self._save(session, settings, file, result)

            session.commit()

            # Old vectors come out only once the database no longer points at their chunks.
            self._vector_store.delete_points(settings.index_id, replaced_chunk_ids)

            if isinstance(result, Failed):
                failed += 1
            else:
                indexed += 1

        logger.info("Index job %s finished: %d indexed, %d failed", job.id, indexed, failed)

    def _build(self, file: PendingFile, settings: IndexSettings) -> FileResult:
        """Read, parse and embed one file. Takes no session: this is the slow part."""
        try:
            content_hash = hashlib.sha256(file.path.read_bytes()).hexdigest()
        except OSError as e:
            return Failed(error=f"Couldn't read the file: {e.strerror or e}")

        if content_hash == file.previous_hash:
            return Unchanged()

        try:
            processed = self._processor.process(file.path, settings.chunking)
        except DocumentProcessingError as e:
            return Failed(error=str(e))

        vectors = self._embedder.embed_documents(
            settings.model, [chunk.contextualized_text for chunk in processed]
        )
        return Indexed(content_hash=content_hash, chunks=processed, vectors=vectors)

    def _save(
        self, session: Session, settings: IndexSettings, file: PendingFile, result: FileResult
    ) -> list[uuid.UUID]:
        """Apply one file's result to the session. Returns the ids of the chunks it replaced."""
        row = session.get(IndexDocument, file.index_document_id)
        if row is None:
            # The index was deleted while this file was being built.
            return []

        match result:
            case Unchanged():
                row.status = IndexDocumentStatus.INDEXED
                row.error = None
                clear_stale_when_indexed(session, file.document_id)
                return []

            case Failed(error=error):
                row.status = IndexDocumentStatus.FAILED
                row.error = error[:MAX_ERROR_LENGTH]
                logger.info("Indexing %s failed: %s", file.path, error)
                return []

            case Indexed():
                chunks = [
                    Chunk(
                        id=uuid.uuid4(),
                        index_id=settings.index_id,
                        document_id=file.document_id,
                        ordinal=ordinal,
                        text=chunk.text,
                        contextualized_text=chunk.contextualized_text,
                        headings=list(chunk.headings),
                    )
                    for ordinal, chunk in enumerate(result.chunks)
                ]
                # New vectors go in before the database switches to the new chunks. If anything
                # stops halfway, Qdrant only has extra points without a chunk row, which search
                # ignores; a chunk row always has its vector.
                self._vector_store.upsert(
                    settings.index_id,
                    [
                        VectorPoint(chunk_id=chunk.id, document_id=file.document_id, vector=vector)
                        for chunk, vector in zip(chunks, result.vectors, strict=True)
                    ],
                )

                document_chunks = _filter_chunks_by_document(settings.index_id, file.document_id)
                old_chunk_ids = list(session.scalars(select(Chunk.id).where(document_chunks)))
                session.execute(delete(Chunk).where(document_chunks))
                session.add_all(chunks)
                row.status = IndexDocumentStatus.INDEXED
                row.error = None
                row.indexed_at = utc_now()
                row.content_hash = result.content_hash
                row.chunk_count = len(chunks)
                clear_stale_when_indexed(session, file.document_id)
                return old_chunk_ids


def _filter_chunks_by_document(index_id: uuid.UUID, document_id: uuid.UUID) -> ColumnElement[bool]:
    return (Chunk.index_id == index_id) & (Chunk.document_id == document_id)


def _read_settings(session: Session, index_id: uuid.UUID) -> IndexSettings | None:
    """Read what the job needs from its index."""
    index = session.get(Index, index_id)
    return IndexSettings.from_index(index) if index is not None else None


def _read_next_file(session: Session, index_id: uuid.UUID) -> PendingFile | None:
    """Read the next pending file of the index."""
    file = session.execute(
        select(
            IndexDocument.id,
            IndexDocument.document_id,
            Document.display_path,
            IndexDocument.content_hash,
        )
        .join(Document)
        .where(
            IndexDocument.index_id == index_id,
            IndexDocument.status == IndexDocumentStatus.PENDING,
        )
        .order_by(Document.display_path)
        .limit(1)
    ).one_or_none()

    if file is None:
        return None

    return PendingFile(
        index_document_id=file.id,
        document_id=file.document_id,
        path=Path(file.display_path),
        previous_hash=file.content_hash,
    )


def _parse_index_id(job: Job) -> uuid.UUID:
    index_id = job.payload.get("index_id")
    try:
        return uuid.UUID(str(index_id))
    except ValueError as e:
        raise ValueError(f"Index job {job.id} has an invalid payload: {job.payload!r}") from e
