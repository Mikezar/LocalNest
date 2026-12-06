import uuid

from localnest.errors import BaseError


class IndexAlreadyExistsError(BaseError):
    status_code = 409

    def __init__(self, index_name: str):
        super().__init__(f"Index with name '{index_name}' already exists.")


class ModelNotFoundError(BaseError):
    status_code = 400

    def __init__(self, model_id: uuid.UUID):
        super().__init__(f"Embedding model with id '{model_id}' does not exist.")


class IndexNotFoundError(BaseError):
    status_code = 404

    def __init__(self, index_id: uuid.UUID):
        super().__init__(f"Index with id '{index_id}' does not exist.")


class IncorrectChunkSizeError(BaseError):
    status_code = 422

    def __init__(self, chunk_max_tokens: int, min_tokens: int, max_tokens: int):
        super().__init__(
            f"Chunk size {chunk_max_tokens} is invalid. "
            f"It must be between {min_tokens} and {max_tokens} tokens."
        )
