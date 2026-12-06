from localnest.errors import BaseError


class HubUnavailableError(BaseError):
    status_code = 503

    def __init__(self) -> None:
        super().__init__("Hugging Face can't be reached. Check your internet connection.")


class HubModelNotFoundError(BaseError):
    status_code = 400

    def __init__(self, name: str):
        super().__init__(f"There is no model '{name}' on Hugging Face.")


class ModelAlreadyAddedError(BaseError):
    status_code = 409

    def __init__(self, name: str):
        super().__init__(f"Model '{name}' is already added.")


class UnsuitableModelError(BaseError):
    status_code = 422

    def __init__(self, name: str, reasons: list[str]):
        super().__init__(f"Model '{name}' can't be used. " + " ".join(reasons))


class ModelNotFoundError(BaseError):
    status_code = 404

    def __init__(self, model_id: object):
        super().__init__(f"Model with id '{model_id}' does not exist.")


class BuiltinModelError(BaseError):
    status_code = 409

    def __init__(self, name: str):
        super().__init__(f"Model '{name}' is built in and can't be removed.")


class ModelInUseError(BaseError):
    status_code = 409

    def __init__(self, name: str, index_count: int):
        indexes = "1 index" if index_count == 1 else f"{index_count} indexes"
        super().__init__(f"Model '{name}' is used by {indexes}. Delete them first.")
