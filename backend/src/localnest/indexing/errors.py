from localnest.errors import BaseError


class DocumentProcessingError(BaseError):
    status_code = 422

    def __init__(self, file_name: str, reason: str):
        super().__init__(f"Couldn't read '{file_name}': {reason}")


class EmbeddingDimensionMismatchError(BaseError):
    status_code = 500

    def __init__(self, name: str, expected: int, actual: int):
        super().__init__(
            f"Model '{name}' produces {actual}-dimensional vectors, but {expected} were expected."
        )
