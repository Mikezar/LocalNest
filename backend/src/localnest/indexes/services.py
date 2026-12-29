import uuid

from sqlalchemy import delete, select
from sqlalchemy.orm import Session, selectinload

from localnest.db.models import Chunk, Index, IndexDocument, Model
from localnest.indexes.errors import (
    IncorrectChunkSizeError,
    IndexAlreadyExistsError,
    IndexNotFoundError,
    ModelNotFoundError,
)
from localnest.indexes.schemas import CreateIndexRequest
from localnest.indexing.services import queue_whole_corpus
from localnest.indexing.vectors import VectorStore

MIN_CHUNK_TOKENS = 64


def get_indexes(session: Session) -> list[Index]:
    return list(
        session.scalars(
            select(Index).options(selectinload(Index.model)).order_by(Index.created_at.desc())
        )
    )


def get_indexed_documents(session: Session, document_id: uuid.UUID) -> list[IndexDocument]:
    return list(
        session.scalars(
            select(IndexDocument)
            .where(IndexDocument.document_id == document_id)
            .order_by(IndexDocument.indexed_at.desc())
        )
    )


def get_indexed_chunks(
    session: Session, index_id: uuid.UUID, document_id: uuid.UUID
) -> list[Chunk]:
    return list(
        session.scalars(
            select(Chunk)
            .where(Chunk.index_id == index_id, Chunk.document_id == document_id)
            .order_by(Chunk.ordinal)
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
    session.flush()
    queue_whole_corpus(session, new_index.id)
    session.commit()
    return new_index


def delete_index(session: Session, vector_store: VectorStore, id: uuid.UUID) -> None:
    index = session.get(Index, id)
    if index is None:
        raise IndexNotFoundError(id)

    session.execute(delete(Chunk).where(Chunk.index_id == id))
    session.execute(delete(IndexDocument).where(IndexDocument.index_id == id))
    session.delete(index)
    session.commit()
    vector_store.drop_collection(id)
