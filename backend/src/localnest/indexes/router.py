from uuid import UUID

from fastapi import APIRouter

from localnest.db.models import Index
from localnest.db.session import SessionDep
from localnest.indexing.dependencies import VectorStoreDep
from localnest.indexing.models import IndexProgress
from localnest.indexing.services import (
    get_index_progress,
    get_indexed_chunks,
    get_indexed_documents,
)

from .schemas import (
    CreateIndexRequest,
    IndexedDocumentChunksResponse,
    IndexedDocumentResponse,
    IndexResponse,
)
from .services import create_index as create_index_service
from .services import delete_index as delete_index_service
from .services import get_indexes

router = APIRouter()


@router.get("/indexes")
def read_indexes(session: SessionDep) -> list[IndexResponse]:
    indexes = get_indexes(session)
    progress = get_index_progress(session)
    return [
        _map_to_index_response(index, progress.get(index.id, IndexProgress())) for index in indexes
    ]


@router.post("/indexes", status_code=201)
def create_index(request: CreateIndexRequest, session: SessionDep) -> IndexResponse:
    index = create_index_service(session, request)
    progress = get_index_progress(session)
    return _map_to_index_response(index, progress.get(index.id, IndexProgress()))


@router.delete("/indexes/{index_id:uuid}", status_code=204)
def delete_index(index_id: UUID, session: SessionDep, vector_store: VectorStoreDep) -> None:
    delete_index_service(session, vector_store, index_id)


@router.get("/documents/{document_id:uuid}/indexes")
def read_indexes_for_document(
    document_id: UUID, session: SessionDep
) -> list[IndexedDocumentResponse]:
    indexed_documents = get_indexed_documents(session, document_id)

    return [
        IndexedDocumentResponse(
            document_id=indexed_document.document_id,
            index_id=indexed_document.index_id,
            index_name=indexed_document.index.name,
            status=indexed_document.status,
            error=indexed_document.error,
            chunk_count=indexed_document.chunk_count,
            indexed_at=indexed_document.indexed_at,
        )
        for indexed_document in indexed_documents
    ]


@router.get("/indexes/{index_id:uuid}/documents/{document_id:uuid}/chunks")
def read_chunks_for_document(
    index_id: UUID, document_id: UUID, session: SessionDep
) -> list[IndexedDocumentChunksResponse]:
    indexed_chunks = get_indexed_chunks(session, index_id, document_id)

    return [
        IndexedDocumentChunksResponse(
            chunk_id=indexed_chunk.id,
            ordinal=indexed_chunk.ordinal,
            headings=indexed_chunk.headings,
            text=indexed_chunk.text,
        )
        for indexed_chunk in indexed_chunks
    ]


def _map_to_index_response(index: Index, progress: IndexProgress) -> IndexResponse:
    return IndexResponse(
        id=str(index.id),
        name=index.name,
        model_id=index.model_id,
        embedding_model=index.model.name,
        chunk_max_tokens=index.chunk_max_tokens,
        dimension=index.model.dimensions,
        created_at=index.created_at,
        documents_total=progress.total,
        documents_indexed=progress.indexed,
        documents_failed=progress.failed,
    )
