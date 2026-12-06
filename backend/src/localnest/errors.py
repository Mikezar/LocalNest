class BaseError(Exception):
    """An error the API reports to the client, with the HTTP status code it maps to."""

    status_code: int = 500
