import uuid

from sqlalchemy import select
from sqlalchemy.orm import Session

from localnest.db.models import Index
from localnest.indexes.errors import (
    IncorrectChunkSizeError,
    IndexAlreadyExistsError,
    IndexNotFoundError,
    ModelNotFoundError,
)
from localnest.indexes.schemas import CreateIndexRequest

from .catalog import MIN_CHUNK_TOKENS, get_embedding_model_by_id


def get_indexes(session: Session) -> list[Index]:
    return list(session.scalars(select(Index).order_by(Index.created_at.desc())))


def create_index(session: Session, request: CreateIndexRequest) -> Index:
    index = session.scalar(select(Index).where(Index.name == request.name))

    if index is not None:
        raise IndexAlreadyExistsError(request.name)

    embedding_model = get_embedding_model_by_id(request.embedding_model)

    if embedding_model is None:
        raise ModelNotFoundError(request.embedding_model)

    if (
        request.chunk_max_tokens < MIN_CHUNK_TOKENS
        or request.chunk_max_tokens > embedding_model.max_tokens
    ):
        raise IncorrectChunkSizeError(
            request.chunk_max_tokens, MIN_CHUNK_TOKENS, embedding_model.max_tokens
        )

    new_index = Index(
        name=request.name,
        embedding_model=embedding_model.id,
        chunk_max_tokens=request.chunk_max_tokens,
        dimension=embedding_model.dimensions,
    )
    session.add(new_index)
    session.commit()
    return new_index


def delete_index(session: Session, id: uuid.UUID) -> None:
    index = session.get(Index, id)
    if index is None:
        raise IndexNotFoundError(id)

    session.delete(index)
    session.commit()
