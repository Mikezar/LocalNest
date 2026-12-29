from typing import Annotated

from fastapi import Depends, Request

from localnest.indexing.vectors import VectorStore


def get_vector_store(request: Request) -> VectorStore:
    vector_store: VectorStore = request.app.state.vector_store
    return vector_store


VectorStoreDep = Annotated[VectorStore, Depends(get_vector_store)]
