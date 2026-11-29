import time
import uuid
from collections.abc import Callable
from pathlib import Path

import pytest
from alembic.config import Config
from alembic.migration import MigrationContext
from alembic.script import ScriptDirectory
from fastapi.testclient import TestClient
from sqlalchemy import create_engine, inspect, select
from sqlalchemy.orm import Session, sessionmaker

from localnest.config import Settings
from localnest.db.migrations import MIGRATIONS_DIR
from localnest.db.models import Document, Job, JobStatus
from localnest.main import app


@pytest.fixture
def data_dir(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch, migrate: Callable[[str], None]
) -> Path:
    data_dir = tmp_path / "data"
    data_dir.mkdir()
    monkeypatch.setenv("LOCALNEST_DATA_DIR", str(data_dir))
    monkeypatch.setenv("LOCALNEST_WORKER_POLL_INTERVAL", "0.05")
    migrate(Settings().database_url)
    return data_dir


def test_startup_creates_the_database_on_a_fresh_install(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    # No migrate fixture: a fresh clone has no database at all.
    data_dir = tmp_path / "fresh"
    monkeypatch.setenv("LOCALNEST_DATA_DIR", str(data_dir))
    monkeypatch.setenv("LOCALNEST_WORKER_ENABLED", "false")

    with TestClient(app) as client:
        assert client.get("/jobs").json() == []
        assert client.get("/documents").json() == []

    engine = create_engine(Settings().database_url)
    with engine.connect() as connection:
        current = MigrationContext.configure(connection).get_current_revision()
    tables = set(inspect(engine).get_table_names())
    engine.dispose()

    assert {"documents", "jobs", "document_tasks"} <= tables
    assert current == ScriptDirectory.from_config(_alembic_config()).get_current_head()


def _alembic_config() -> Config:
    config = Config()
    config.set_main_option("script_location", str(MIGRATIONS_DIR))
    return config


def test_lifespan_uses_the_configured_data_dir(data_dir: Path) -> None:
    with TestClient(app):
        assert Path(app.state.engine.url.database).parent == data_dir


def test_worker_runs_while_the_app_is_up_and_stops_on_shutdown(data_dir: Path) -> None:
    with TestClient(app):
        worker = app.state.worker
        assert worker is not None
        assert worker._thread.is_alive()

    assert not worker._thread.is_alive()
    assert app.state.worker is None


def test_worker_can_be_disabled(data_dir: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv("LOCALNEST_WORKER_ENABLED", "false")

    with TestClient(app):
        assert app.state.worker is None


def test_posted_scan_is_processed_by_the_worker(data_dir: Path, tmp_path: Path) -> None:
    folder = tmp_path / "library"
    folder.mkdir()
    (folder / "a.txt").write_text("a")
    (folder / "b.md").write_text("b")

    with TestClient(app) as client:
        response = client.post(f"/directories/{folder.as_posix()}")
        assert response.status_code == 202
        job_id = uuid.UUID(response.json()["job_id"])

        session_factory: sessionmaker[Session] = app.state.session_factory
        deadline = time.monotonic() + 5
        while True:
            with session_factory() as session:
                job = session.get_one(Job, job_id)
                names = sorted(document.name for document in session.scalars(select(Document)))
            if job.status == JobStatus.COMPLETED:
                break
            assert job.status != JobStatus.FAILED, job.error
            assert time.monotonic() < deadline, "scan job was not processed"
            time.sleep(0.02)

    assert names == ["a.txt", "b.md"]
