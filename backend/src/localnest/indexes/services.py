import uuid

from sqlalchemy import select
from sqlalchemy.orm import Session

from localnest.db.models import Index
from localnest.indexes.schemas import CreateIndexRequest

from .catalog import get_embedding_model_by_id


def get_indexes(session: Session) -> list[Index]:
    return list(session.scalars(select(Index).order_by(Index.created_at.desc())))


def create_index(session: Session, request: CreateIndexRequest) -> Index:
    index = session.scalar(select(Index).where(Index.name == request.name))

    if index is not None:
        raise ValueError(f"Index with name '{request.name}' already exists.")

    embedding_model = get_embedding_model_by_id(request.embedding_model)

    if embedding_model is None:
        raise ValueError(f"Embedding model '{request.embedding_model}' does not exist.")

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
        raise ValueError(f"Index with id '{id}' does not exist.")

    session.delete(index)
    session.commit()
