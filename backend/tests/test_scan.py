from pathlib import Path

import pytest
from sqlalchemy import select
from sqlalchemy.orm import Session

from localnest.db.models import Document, DocumentStatus, Job, JobKind, JobStatus
from localnest.documents.paths import to_path_key
from localnest.jobs.scan import run_scan_job


def running_scan_job(session: Session, path: Path | str) -> Job:
    job = Job(kind=JobKind.SCAN, status=JobStatus.RUNNING, payload={"path": str(path)})
    session.add(job)
    session.commit()
    return job


def document_names(session: Session) -> list[str]:
    return sorted(document.name for document in session.scalars(select(Document)))


@pytest.fixture
def library(tmp_path: Path) -> Path:
    root = tmp_path / "library"
    root.mkdir()
    (root / "notes.txt").write_text("notes")
    (root / "readme.md").write_text("readme")
    (root / "program.exe").write_text("not a document")
    deep = root.joinpath(*[f"level{i}" for i in range(12)])
    deep.mkdir(parents=True)
    (deep / "deep.txt").write_text("deep")
    return root


def test_scan_registers_supported_files_at_any_depth(session: Session, library: Path) -> None:
    run_scan_job(session, running_scan_job(session, library))
    session.commit()

    assert document_names(session) == ["deep.txt", "notes.txt", "readme.md"]


def test_scan_stores_file_details(session: Session, library: Path) -> None:
    run_scan_job(session, running_scan_job(session, library))
    session.commit()

    file = library / "notes.txt"
    document = session.scalars(select(Document).where(Document.name == "notes.txt")).one()
    assert document.status == DocumentStatus.NEW
    assert document.path_key == to_path_key(file)
    assert document.display_path == str(file)
    assert document.extension == ".txt"
    assert document.size_bytes == file.stat().st_size


def test_scan_of_single_file_registers_only_that_file(session: Session, library: Path) -> None:
    run_scan_job(session, running_scan_job(session, library / "notes.txt"))
    session.commit()

    assert document_names(session) == ["notes.txt"]


def test_rescan_does_not_duplicate_documents(session: Session, library: Path) -> None:
    run_scan_job(session, running_scan_job(session, library))
    session.commit()
    (library / "added.txt").write_text("new file")

    run_scan_job(session, running_scan_job(session, library))
    session.commit()

    assert document_names(session) == ["added.txt", "deep.txt", "notes.txt", "readme.md"]


def test_scan_of_missing_path_raises(session: Session, tmp_path: Path) -> None:
    job = running_scan_job(session, tmp_path / "gone")

    with pytest.raises(FileNotFoundError):
        run_scan_job(session, job)


@pytest.mark.parametrize("payload", [{}, {"path": ""}, {"path": 42}])
def test_scan_with_invalid_payload_raises(session: Session, payload: dict[str, object]) -> None:
    job = Job(kind=JobKind.SCAN, status=JobStatus.RUNNING, payload=payload)
    session.add(job)
    session.commit()

    with pytest.raises(ValueError, match="invalid payload"):
        run_scan_job(session, job)


def test_scan_rejects_wrong_kind_or_status(session: Session, library: Path) -> None:
    index_job = Job(kind=JobKind.INDEX, status=JobStatus.RUNNING, payload={"path": str(library)})
    queued_job = Job(kind=JobKind.SCAN, status=JobStatus.QUEUED, payload={"path": str(library)})
    session.add_all([index_job, queued_job])
    session.commit()

    with pytest.raises(ValueError, match="SCAN"):
        run_scan_job(session, index_job)
    with pytest.raises(ValueError, match="RUNNING"):
        run_scan_job(session, queued_job)
