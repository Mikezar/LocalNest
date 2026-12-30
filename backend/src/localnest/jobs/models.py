from dataclasses import dataclass


@dataclass
class ScanJobPayload:
    path: str


@dataclass
class IndexJobPayload:
    index_id: str


@dataclass
class SyncJobPayload:
    """A sync checks the whole corpus, so it carries nothing."""
