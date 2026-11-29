import uuid

from fastapi import APIRouter, HTTPException

from localnest.db.models import Job
from localnest.db.session import SessionDep
from localnest.jobs.schemas import JobResponse
from localnest.jobs.services import get_job, get_jobs

router = APIRouter()


@router.get("/jobs")
def read_jobs(session: SessionDep) -> list[JobResponse]:
    jobs = get_jobs(session)

    return [_get_job_response(job) for job in jobs]


@router.get("/jobs/{job_id:uuid}")
def read_job(session: SessionDep, job_id: uuid.UUID) -> JobResponse:
    job = get_job(session, job_id)

    if job is None:
        raise HTTPException(status_code=404, detail=f"Job with ID '{job_id}' not found.")

    return _get_job_response(job)


def _get_job_response(job: Job) -> JobResponse:
    return JobResponse(
        id=job.id,
        kind=job.kind,
        status=job.status,
        created_at=job.created_at,
        started_at=job.started_at,
        finished_at=job.finished_at,
        payload=job.payload,
        error=job.error,
    )
