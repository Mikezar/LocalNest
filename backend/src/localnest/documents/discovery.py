import os
from collections.abc import Iterator
from datetime import UTC, datetime
from pathlib import Path

from localnest.documents.models import DocumentFile, Drive, Folder, Node

SUPPORTED_EXTENSIONS = frozenset({".txt", ".md", ".pdf", ".docx"})
MAX_DEPTH = 10


def list_drives() -> tuple[Drive, ...]:
    drives = [Path(drive).as_posix() for drive in os.listdrives()]

    return tuple(
        Drive(name=drive, path=Path(drive), modified_at=datetime.now(UTC)) for drive in drives
    )


def discover_filesystem(directory: Path, depth: int = 1) -> tuple[Node, ...]:
    if depth > MAX_DEPTH:
        raise ValueError(f"Depth {depth} exceeds maximum allowed depth of {MAX_DEPTH}")

    if not directory.exists():
        raise FileNotFoundError(f"{directory} does not exist")

    if not directory.is_dir():
        raise NotADirectoryError(f"{directory} is not a valid directory")

    nodes: list[Node] = []

    for item in sorted(directory.iterdir(), key=lambda p: p.name.casefold()):
        try:
            if item.is_file() and is_file_supported(item):
                nodes.append(create_document_file(item))
            elif item.is_dir() and is_directory_supported(item):
                nodes.append(
                    Folder(
                        name=item.name,
                        path=item,
                        modified_at=datetime.fromtimestamp(item.stat().st_mtime, UTC),
                        children=discover_filesystem(item, depth=depth - 1) if depth > 0 else (),
                    )
                )
        except PermissionError:
            continue
    return tuple(nodes)


def iter_supported_files(path: Path) -> Iterator[DocumentFile]:
    """Yield every supported file at or below path, with no depth limit."""
    if path.is_file():
        if is_file_supported(path):
            yield create_document_file(path)
        return

    try:
        items = list(path.iterdir())
    except PermissionError:
        return

    for item in items:
        try:
            if item.is_file() and is_file_supported(item):
                yield create_document_file(item)
            elif item.is_dir() and is_directory_supported(item):
                yield from iter_supported_files(item)
        except PermissionError:
            continue


def create_document_file(item: Path) -> DocumentFile:
    item_stat = item.stat()
    return DocumentFile(
        name=item.name,
        path=item,
        extension=item.suffix.lower(),
        modified_at=datetime.fromtimestamp(item_stat.st_mtime, UTC),
        size_bytes=item_stat.st_size,
    )


def is_directory_supported(directory: Path) -> bool:
    return directory.exists() and not directory.is_symlink() and not directory.is_junction()


def is_file_supported(file: Path) -> bool:
    return (
        file.exists()
        and not file.is_symlink()
        and not file.is_junction()
        and file.suffix.lower() in SUPPORTED_EXTENSIONS
    )
