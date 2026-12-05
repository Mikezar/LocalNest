import uuid

from localnest.errors import BaseError


class IndexAlreadyExistsError(BaseError):
    def __init__(self, index_name: str):
        super().__init__(f"Index with name '{index_name}' already exists.", status_code=409)


class ModelNotFoundError(BaseError):
    def __init__(self, model_id: str):
        super().__init__(f"Embedding model with id '{model_id}' does not exist.", status_code=400)


class IndexNotFoundError(BaseError):
    def __init__(self, index_id: uuid.UUID):
        super().__init__(f"Index with id '{index_id}' does not exist.", status_code=404)


class IncorrectChunkSizeError(BaseError):
    def __init__(self, chunk_max_tokens: int, min_tokens: int, max_tokens: int):
        super().__init__(
            f"Chunk size '{chunk_max_tokens}' is invalid. It must be between '{min_tokens}' "
            + f"and '{max_tokens}'.",
            status_code=422,
        )
