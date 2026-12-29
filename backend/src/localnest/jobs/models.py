from dataclasses import dataclass


@dataclass
class ScanJobPayload:
    path: str


@dataclass
class IndexJobPayload:
    index_id: str
