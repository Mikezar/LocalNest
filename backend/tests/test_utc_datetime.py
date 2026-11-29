from datetime import UTC, datetime, timedelta, timezone

import pytest
from sqlalchemy import select, text
from sqlalchemy.exc import StatementError
from sqlalchemy.orm import Session

from localnest.db.models import Job, JobKind, JobStatus


def add_job(session: Session, created_at: datetime) -> Job:
    job = Job(kind=JobKind.SCAN, status=JobStatus.QUEUED, payload={}, created_at=created_at)
    session.add(job)
    session.commit()
    session.expire_all()
    return job


def test_values_come_back_timezone_aware_in_utc(session: Session) -> None:
    created = datetime(2026, 6, 1, 12, 30, tzinfo=UTC)
    job = add_job(session, created)

    loaded = session.scalars(select(Job).where(Job.id == job.id)).one()

    assert loaded.created_at == created
    assert loaded.created_at.tzinfo == UTC


def test_other_timezones_are_stored_as_utc(session: Session) -> None:
    copenhagen_summer = timezone(timedelta(hours=2))
    job = add_job(session, datetime(2026, 6, 1, 14, 30, tzinfo=copenhagen_summer))

    stored = session.scalar(text("SELECT created_at FROM jobs WHERE id = :id"), {"id": job.id.hex})

    assert stored is not None and str(stored).startswith("2026-06-01 12:30:00")


def test_naive_datetimes_are_rejected(session: Session) -> None:
    with pytest.raises(StatementError, match="Naive datetime"):
        add_job(session, datetime(2026, 6, 1, 12, 30))


def test_null_stays_null(session: Session) -> None:
    job = add_job(session, datetime(2026, 6, 1, tzinfo=UTC))

    assert session.get_one(Job, job.id).started_at is None


def test_json_responses_include_the_utc_offset(session: Session) -> None:
    job = add_job(session, datetime(2026, 6, 1, 12, 30, tzinfo=UTC))

    assert session.get_one(Job, job.id).created_at.isoformat() == "2026-06-01T12:30:00+00:00"
