import uuid
from pathlib import Path
from typing import Annotated

from fastapi import APIRouter, HTTPException, Query
from fastapi.responses import FileResponse

from localnest.db.models import Document
from localnest.db.session import SessionDep
from localnest.documents import discover_filesystem, list_drives
from localnest.documents.schemas import (
    DeleteDocumentsRequest,
    DocumentResponse,
    FileSystem,
    JobQueuedResponse,
    to_file_system_dto,
)
from localnest.documents.services import delete_documents as delete_indexed_documents
from localnest.documents.services import get_document, get_documents
from localnest.indexing.dependencies import VectorStoreDep
from localnest.indexing.models import DocumentProgress
from localnest.indexing.services import count_indexes, get_document_progress
from localnest.jobs.services import create_scan_job, create_sync_job

router = APIRouter()

MEDIA_TYPES = {
    ".pdf": "application/pdf",
    ".docx": "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    ".md": "text/markdown",
    ".txt": "text/plain",
}


@router.get("/drives")
def read_drives() -> list[FileSystem]:
    nodes = list_drives()

    return to_file_system_dto(nodes)


@router.get("/directories/{path:path}")
def read_directory(path: str, depth: Annotated[int, Query(ge=0, le=10)] = 1) -> list[FileSystem]:
    try:
        nodes = discover_filesystem(Path(path), depth)
    except FileNotFoundError as e:
        raise HTTPException(status_code=404, detail=str(e)) from e
    except NotADirectoryError as e:
        raise HTTPException(status_code=400, detail=str(e)) from e

    return to_file_system_dto(nodes)


@router.post("/directories/{path:path}", status_code=202)
def scan_directory(session: SessionDep, path: str) -> JobQueuedResponse:
    try:
        job = create_scan_job(session, Path(path))
    except FileNotFoundError as e:
        raise HTTPException(status_code=404, detail=str(e)) from e
    except NotADirectoryError as e:
        raise HTTPException(status_code=400, detail=str(e)) from e

    return JobQueuedResponse(job_id=job.id, status=job.status)


@router.get("/documents")
def read_documents(session: SessionDep) -> list[DocumentResponse]:
    documents = get_documents(session)
    indexes_total = count_indexes(session)
    progress = get_document_progress(session)

    return [
        _map_to_document_response(
            document, indexes_total, progress.get(document.id, DocumentProgress())
        )
        for document in documents
    ]


@router.get("/documents/{document_id}/file")
def read_document_file(document_id: uuid.UUID, session: SessionDep) -> FileResponse:
    """The file itself, served inline so the browser can show it."""
    document = get_document(session, document_id)
    if document is None:
        raise HTTPException(status_code=404, detail="Document not found")

    path = Path(document.display_path)
    if not path.is_file():
        raise HTTPException(status_code=404, detail="The file is not on disk")

    return FileResponse(
        path,
        media_type=MEDIA_TYPES.get(document.extension.lower(), "application/octet-stream"),
        filename=document.name,
        content_disposition_type="inline",
    )


@router.post("/documents/sync", status_code=202)
def sync_documents(session: SessionDep) -> JobQueuedResponse:
    """Queue a check of every corpus file against disk."""
    job = create_sync_job(session)

    return JobQueuedResponse(job_id=job.id, status=job.status)


@router.post("/documents/delete", status_code=204)
def delete_documents(
    request: DeleteDocumentsRequest, session: SessionDep, vector_store: VectorStoreDep
) -> None:
    delete_indexed_documents(session, vector_store, request.ids)


def _map_to_document_response(
    document: Document, indexes_total: int, progress: DocumentProgress
) -> DocumentResponse:
    return DocumentResponse(
        id=document.id,
        name=document.name,
        path_key=str(document.path_key),
        display_path=str(document.display_path),
        status=document.status,
        extension=document.extension,
        size_bytes=document.size_bytes,
        created_at=document.created_at,
        modified_at_disk=document.modified_at_disk,
        indexes_total=indexes_total,
        indexes_indexed=progress.indexed,
        indexes_failed=progress.failed,
    )
