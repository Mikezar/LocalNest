import os
from collections.abc import Iterator
from datetime import UTC, datetime
from pathlib import Path

from localnest.documents.models import DocumentFile, Drive, Folder, Node

SUPPORTED_EXTENSIONS = frozenset({".txt", ".md", ".pdf", ".docx"})
MAX_DEPTH = 10


# Where Unix systems mount volumes: macOS under /Volumes, Linux desktops under
# /media/<user>/ or /run/media/<user>/, admins under /mnt.
VOLUME_PATTERNS = ("Volumes/*", "mnt/*", "media/*/*", "run/media/*/*")


def list_drives() -> tuple[Drive, ...]:
    """The top level of the file tree: drive letters on Windows, the root and volumes elsewhere."""
    if not hasattr(os, "listdrives"):
        return _list_volumes()

    drives = [Path(drive).as_posix() for drive in os.listdrives()]

    return tuple(
        Drive(name=drive, path=Path(drive), modified_at=datetime.now(UTC)) for drive in drives
    )


def _list_volumes(root: Path = Path("/")) -> tuple[Drive, ...]:
    """The root volume plus every directory at a conventional mount point below it.

    A mount that links back to the root (the macOS boot volume under /Volumes) or is listed
    twice appears once. A volume that cannot be read (a stale network mount) is skipped.
    """
    seen = {root.resolve()}
    volumes: list[Drive] = []

    for pattern in VOLUME_PATTERNS:
        for path in sorted(root.glob(pattern)):
            try:
                if not path.is_dir():
                    continue
                resolved = path.resolve()
                if resolved in seen:
                    continue
                modified_at = datetime.fromtimestamp(path.stat().st_mtime, UTC)
            except OSError:
                continue
            seen.add(resolved)
            volumes.append(Drive(name=path.name, path=path, modified_at=modified_at))

    volumes.sort(key=lambda volume: volume.name.casefold())
    return Drive(name="/", path=root, modified_at=datetime.now(UTC)), *volumes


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
