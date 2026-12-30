import uuid
from collections.abc import Collection, Iterable, Mapping
from itertools import batched

from sqlalchemy import delete, select
from sqlalchemy.orm import Session

from localnest.db.constants import LOOKUP_BATCH_SIZE
from localnest.db.models import Document, DocumentStatus
from localnest.db.session import SessionDep
from localnest.documents.models import DocumentFile
from localnest.indexing.services import detach_documents
from localnest.indexing.vectors import VectorStore


def get_documents(session: SessionDep) -> list[Document]:
    return [document for document in session.scalars(select(Document)).all()]


def get_documents_by_keys(session: Session, path_keys: Iterable[str]) -> dict[str, Document]:
    documents: dict[str, Document] = {}

    for chunk in batched(path_keys, LOOKUP_BATCH_SIZE, strict=False):
        for document in session.scalars(select(Document).where(Document.path_key.in_(chunk))):
            documents[document.path_key] = document

    return documents


def create_documents(session: Session, files_by_key: Mapping[str, DocumentFile]) -> list[Document]:
    documents = [
        Document(
            path_key=path_key,
            display_path=str(file.path),
            name=file.name,
            status=DocumentStatus.NEW,
            extension=file.extension,
            size_bytes=file.size_bytes,
            modified_at_disk=file.modified_at,
        )
        for path_key, file in files_by_key.items()
    ]
    session.add_all(documents)
    return documents


def delete_documents(
    session: Session, vector_store: VectorStore, ids: Collection[uuid.UUID]
) -> None:
    """Remove the documents from the corpus."""
    index_ids = detach_documents(session, ids)
    session.execute(delete(Document).where(Document.id.in_(ids)))
    session.commit()

    for index_id in index_ids:
        vector_store.delete_documents(index_id, list(ids))


def has_changed_on_disk(document: Document, file: DocumentFile) -> bool:
    return document.modified_at_disk != file.modified_at or document.size_bytes != file.size_bytes


def mark_stale(document: Document, file: DocumentFile) -> None:
    document.status = DocumentStatus.STALE
    document.modified_at_disk = file.modified_at
    document.size_bytes = file.size_bytes
