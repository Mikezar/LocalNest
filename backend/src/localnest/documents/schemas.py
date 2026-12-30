import uuid
from datetime import datetime
from typing import Annotated

from pydantic import BaseModel, Field

from localnest.db.models import DocumentStatus, JobStatus
from localnest.documents.models import DocumentFile, Folder, Node, NodeKind


class FileSystem(BaseModel):
    path: str
    name: str
    kind: NodeKind
    size_bytes: int | None = None
    modified_at: datetime
    children: list[FileSystem] | None = None


class ScanDirectoryResponse(BaseModel):
    job_id: uuid.UUID = Field(..., description="The ID of the created scan job")
    status: JobStatus = Field(..., description="The status of the created scan job")


class DocumentResponse(BaseModel):
    id: uuid.UUID = Field(..., description="The unique ID of the document")
    name: str = Field(..., description="The name of the document")
    path_key: str = Field(..., description="The unique path key of the document")
    display_path: str = Field(..., description="The display path of the document")
    status: DocumentStatus = Field(..., description="The status of the document")
    extension: str | None = Field(None, description="The file extension of the document")
    size_bytes: int = Field(..., description="The size of the document in bytes")
    created_at: datetime = Field(..., description="The creation time of the document")
    modified_at_disk: datetime = Field(
        ..., description="The last modified time of the document on disk"
    )
    indexes_total: int = Field(..., description="The total number of indexes for the document")
    indexes_indexed: int = Field(..., description="The number of indexes that have been indexed")
    indexes_failed: int = Field(..., description="The number of indexes that have failed")


class DeleteDocumentsRequest(BaseModel):
    ids: Annotated[
        list[uuid.UUID],
        Field(min_length=1, max_length=300, description="The IDs of the documents to delete"),
    ]


def to_file_system_dto(nodes: tuple[Node, ...]) -> list[FileSystem]:
    return [
        FileSystem(
            path=n.path.as_posix(),
            name=n.name,
            size_bytes=n.size_bytes if isinstance(n, DocumentFile) else None,
            modified_at=n.modified_at,
            kind=n.kind,
            children=to_file_system_dto(n.children) if isinstance(n, Folder) else None,
        )
        for n in nodes
    ]
