from datetime import UTC, datetime, timedelta
from pathlib import Path

import pytest
from sqlalchemy import select
from sqlalchemy.orm import Session

from localnest.db.models import Document, DocumentStatus
from localnest.documents import services
from localnest.documents.discovery import create_document_file
from localnest.documents.models import DocumentFile
from localnest.documents.paths import to_path_key
from localnest.documents.services import (
    create_documents,
    get_documents_by_keys,
    has_changed_on_disk,
    mark_stale,
)


def make_files(folder: Path, count: int) -> dict[str, DocumentFile]:
    files: dict[str, DocumentFile] = {}
    for i in range(count):
        path = folder / f"file{i}.txt"
        path.write_text(f"content {i}")
        files[to_path_key(path)] = create_document_file(path)
    return files


def test_create_documents_returns_new_documents(session: Session, tmp_path: Path) -> None:
    files = make_files(tmp_path, 2)

    documents = create_documents(session, files)
    session.commit()

    assert {document.path_key for document in documents} == set(files)
    assert all(document.status == DocumentStatus.NEW for document in documents)
    assert len(session.scalars(select(Document)).all()) == 2


def test_get_documents_by_keys_returns_only_known_keys(session: Session, tmp_path: Path) -> None:
    files = make_files(tmp_path, 3)
    create_documents(session, files)
    session.commit()

    found = get_documents_by_keys(session, [*files, "c:/not/registered.txt"])

    assert set(found) == set(files)
    assert all(found[key].path_key == key for key in found)


def test_get_documents_by_keys_works_across_batches(
    session: Session, tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setattr(services, "LOOKUP_BATCH_SIZE", 2)
    files = make_files(tmp_path, 5)
    create_documents(session, files)
    session.commit()

    assert set(get_documents_by_keys(session, files)) == set(files)


def test_get_documents_by_keys_with_no_keys(session: Session) -> None:
    assert get_documents_by_keys(session, []) == {}


def test_unchanged_file_is_not_reported_as_changed_after_reload(
    session: Session, tmp_path: Path
) -> None:
    # Reloading from SQLite must give back the same (UTC) time that was stored.
    files = make_files(tmp_path, 1)
    create_documents(session, files)
    session.commit()
    session.expire_all()

    ((key, file),) = files.items()
    document = get_documents_by_keys(session, [key])[key]

    assert document.modified_at_disk.tzinfo == UTC
    assert not has_changed_on_disk(document, file)


def test_changed_modified_time_or_size_is_detected(session: Session, tmp_path: Path) -> None:
    files = make_files(tmp_path, 1)
    (document,) = create_documents(session, files)
    (file,) = files.values()

    later = DocumentFile(
        name=file.name,
        path=file.path,
        extension=file.extension,
        modified_at=file.modified_at + timedelta(seconds=1),
        size_bytes=file.size_bytes,
    )
    bigger = DocumentFile(
        name=file.name,
        path=file.path,
        extension=file.extension,
        modified_at=file.modified_at,
        size_bytes=file.size_bytes + 1,
    )

    assert has_changed_on_disk(document, later)
    assert has_changed_on_disk(document, bigger)


def test_mark_stale_updates_status_and_disk_details(session: Session, tmp_path: Path) -> None:
    files = make_files(tmp_path, 1)
    (document,) = create_documents(session, files)
    (file,) = files.values()
    changed = DocumentFile(
        name=file.name,
        path=file.path,
        extension=file.extension,
        modified_at=datetime(2030, 1, 1, tzinfo=UTC),
        size_bytes=999,
    )

    mark_stale(document, changed)

    assert document.status == DocumentStatus.STALE
    assert document.modified_at_disk == changed.modified_at
    assert document.size_bytes == 999
