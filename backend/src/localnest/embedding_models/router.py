import uuid
from typing import Annotated

from fastapi import APIRouter, Query

from localnest.db.models import Model
from localnest.db.session import SessionDep

from .hub import HubSearchResult
from .schemas import AddModelRequest, EmbeddingModelResponse, HubModelResponse
from .services import add_model, delete_model, get_models, search_hub

router = APIRouter()


@router.get("/models")
def read_models(session: SessionDep) -> list[EmbeddingModelResponse]:
    return [_map_to_model_response(model, count) for model, count in get_models(session)]


@router.get("/models/search")
def search_models(
    session: SessionDep,
    q: Annotated[str | None, Query(min_length=2, max_length=100)] = None,
    language: Annotated[str | None, Query(pattern=r"^[a-z]{2}$")] = None,
    limit: Annotated[int, Query(ge=1, le=50)] = 20,
) -> list[HubModelResponse]:
    search_results = search_hub(session, q, language, limit)
    return [_map_to_hub_response(result, added) for result, added in search_results]


@router.post("/models", status_code=201)
def create_model(request: AddModelRequest, session: SessionDep) -> EmbeddingModelResponse:
    model = add_model(session, request)
    return _map_to_model_response(model, index_count=0)


@router.delete("/models/{model_id:uuid}", status_code=204)
def remove_model(model_id: uuid.UUID, session: SessionDep) -> None:
    delete_model(session, model_id)


def _display_name(name: str) -> str:
    # "sentence-transformers/all-MiniLM-L6-v2" -> "all-MiniLM-L6-v2"
    return name.rsplit("/", 1)[-1]


def _map_to_model_response(model: Model, index_count: int) -> EmbeddingModelResponse:
    return EmbeddingModelResponse(
        id=model.id,
        name=model.name,
        display_name=_display_name(model.name),
        dimensions=model.dimensions,
        max_tokens=model.max_tokens,
        languages=model.languages,
        license=model.license,
        size_bytes=model.size_bytes,
        revision=model.revision,
        query_prefix=model.query_prefix,
        document_prefix=model.document_prefix,
        is_builtin=model.is_builtin,
        index_count=index_count,
        added_at=model.added_at,
    )


def _map_to_hub_response(result: HubSearchResult, already_added: bool) -> HubModelResponse:
    return HubModelResponse(
        name=result.name,
        display_name=_display_name(result.name),
        downloads=result.downloads,
        likes=result.likes,
        license=result.license,
        languages=result.languages,
        parameters=result.parameters,
        already_added=already_added,
        size_bytes=result.size_bytes,
    )
