from dataclasses import dataclass


@dataclass
class ScanJobPayload:
    path: str


@dataclass
class IndexJobPayload:
    scan_job_id: str
