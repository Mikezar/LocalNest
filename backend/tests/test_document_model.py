from datetime import UTC, datetime, timedelta

from localnest.db.models import Document, DocumentStatus

# A mapped class is still a plain class: no session or database is needed to test its behaviour.

SEEN_AT = datetime(2026, 12, 1, 12, 0, tzinfo=UTC)


def a_document(status: DocumentStatus = DocumentStatus.NEW) -> Document:
    return Document(
        name="notes.txt",
        path_key="c:/docs/notes.txt",
        display_path="C:\\Docs\\notes.txt",
        extension=".txt",
        size_bytes=120,
        status=status,
        modified_at_disk=SEEN_AT,
    )


def test_a_file_with_the_same_time_and_size_has_not_changed() -> None:
    assert not a_document().changed_on_disk(SEEN_AT, 120)


def test_a_new_modified_time_or_size_counts_as_a_change() -> None:
    document = a_document()

    assert document.changed_on_disk(SEEN_AT + timedelta(seconds=1), 120)
    assert document.changed_on_disk(SEEN_AT, 121)


def test_mark_stale_records_the_new_disk_details() -> None:
    document = a_document()
    later = SEEN_AT + timedelta(days=1)

    document.mark_stale(later, 999)

    assert document.status == DocumentStatus.STALE
    assert document.modified_at_disk == later
    assert document.size_bytes == 999


def test_mark_missing_keeps_the_last_known_disk_details() -> None:
    document = a_document()

    document.mark_missing()

    assert document.status == DocumentStatus.MISSING
    assert document.modified_at_disk == SEEN_AT
    assert document.size_bytes == 120


def test_reset_status_returns_to_the_resting_status() -> None:
    document = a_document(DocumentStatus.MISSING)

    document.reset_status()

    assert document.status == DocumentStatus.NEW
