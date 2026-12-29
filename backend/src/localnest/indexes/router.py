from uuid import UUID

from fastapi import APIRouter

from localnest.db.models import Index
from localnest.db.session import SessionDep
from localnest.indexing.dependencies import VectorStoreDep
from localnest.indexing.models import IndexProgress
from localnest.indexing.services import get_index_progress

from .schemas import CreateIndexRequest, IndexResponse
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
