import uuid

from sqlalchemy import select
from sqlalchemy.orm import Session, selectinload

from localnest.db.models import Index, Model
from localnest.indexes.errors import (
    IncorrectChunkSizeError,
    IndexAlreadyExistsError,
    IndexNotFoundError,
    ModelNotFoundError,
)
from localnest.indexes.schemas import CreateIndexRequest

MIN_CHUNK_TOKENS = 64


def get_indexes(session: Session) -> list[Index]:
    return list(
        session.scalars(
            select(Index).options(selectinload(Index.model)).order_by(Index.created_at.desc())
        )
    )


def create_index(session: Session, request: CreateIndexRequest) -> Index:
    index = session.scalar(select(Index).where(Index.name == request.name))

    if index is not None:
        raise IndexAlreadyExistsError(request.name)

    model = session.get(Model, request.model_id)

    if model is None:
        raise ModelNotFoundError(request.model_id)

    if request.chunk_max_tokens < MIN_CHUNK_TOKENS or request.chunk_max_tokens > model.max_tokens:
        raise IncorrectChunkSizeError(request.chunk_max_tokens, MIN_CHUNK_TOKENS, model.max_tokens)

    new_index = Index(name=request.name, model=model, chunk_max_tokens=request.chunk_max_tokens)
    session.add(new_index)
    session.commit()
    return new_index


def delete_index(session: Session, id: uuid.UUID) -> None:
    index = session.get(Index, id)
    if index is None:
        raise IndexNotFoundError(id)

    session.delete(index)
    session.commit()
