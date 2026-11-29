import uuid
from datetime import datetime

from pydantic import BaseModel

from localnest.db.models import JobKind, JobStatus


class JobResponse(BaseModel):
    id: uuid.UUID
    kind: JobKind
    status: JobStatus
    payload: dict[str, object]
    created_at: datetime
    started_at: datetime | None
    finished_at: datetime | None
    error: str | None
