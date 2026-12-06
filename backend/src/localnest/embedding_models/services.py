import uuid

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from localnest.db.models import Index, Model

from . import hub
from .errors import (
    BuiltinModelError,
    ModelAlreadyAddedError,
    ModelInUseError,
    ModelNotFoundError,
    UnsuitableModelError,
)
from .hub import HubSearchResult
from .schemas import AddModelRequest
from .suitability import validate


def get_models(session: Session) -> list[tuple[Model, int]]:
    """Every model with how many indexes use it."""
    index_count = select(func.count(Index.id)).where(Index.model_id == Model.id).scalar_subquery()
    rows = session.execute(
        select(Model, index_count).order_by(Model.is_builtin.desc(), Model.added_at.asc())
    )
    return [(model, count) for model, count in rows]


def search_hub(
    session: Session, query: str | None, language: str | None, limit: int
) -> list[tuple[HubSearchResult, bool]]:
    """Hub search results, each marked with whether it's already added."""
    results = hub.search_models(query, language, limit)
    added = set(session.scalars(select(Model.name)))
    return [(result, result.name in added) for result in results]


def add_model(session: Session, request: AddModelRequest) -> Model:
    """Add a new model to the database after validating its suitability."""
    facts = hub.fetch_model_facts(request.name)

    if session.scalar(select(Model).where(Model.name == facts.name)) is not None:
        raise ModelAlreadyAddedError(facts.name)

    reasons = validate(facts)
    if reasons:
        raise UnsuitableModelError(facts.name, reasons)

    model = Model(
        name=facts.name,
        revision=facts.revision,
        dimensions=facts.dimensions,
        max_tokens=facts.max_tokens,
        languages=facts.languages,
        license=facts.license or "",
        size_bytes=facts.size_bytes,
        query_prefix=request.query_prefix or facts.query_prefix,
        document_prefix=request.document_prefix or facts.document_prefix,
        is_builtin=False,
    )
    session.add(model)
    session.commit()
    return model


def delete_model(session: Session, model_id: uuid.UUID) -> None:
    """Delete a model from the database if it exists and is not in use."""
    model = session.get(Model, model_id)
    if model is None:
        raise ModelNotFoundError(model_id)
    if model.is_builtin:
        raise BuiltinModelError(model.name)

    in_use = session.scalar(select(func.count(Index.id)).where(Index.model_id == model.id)) or 0
    if in_use:
        raise ModelInUseError(model.name, in_use)

    session.delete(model)
    session.commit()
