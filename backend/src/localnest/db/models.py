import uuid
from datetime import UTC, datetime
from enum import StrEnum, auto

from sqlalchemy import (
    JSON,
    Boolean,
    Enum,
    ForeignKey,
    Integer,
    String,
    UniqueConstraint,
    Uuid,
)
from sqlalchemy.orm import Mapped, mapped_column, relationship

from localnest.db.base import Base
from localnest.db.types import UtcDateTime


class JobStatus(StrEnum):
    QUEUED = auto()
    RUNNING = auto()
    COMPLETED = auto()
    FAILED = auto()


class DocumentStatus(StrEnum):
    NEW = auto()
    INDEXED = auto()
    STALE = auto()
    FAILED = auto()
    MISSING = auto()


class DocumentTaskStatus(StrEnum):
    QUEUED = auto()
    PROCESSING = auto()
    SUCCEEDED = auto()
    FAILED = auto()
    SKIPPED = auto()


class JobKind(StrEnum):
    SCAN = auto()
    INDEX = auto()
    SYNC = auto()


class IndexDocumentStatus(StrEnum):
    PENDING = auto()
    INDEXED = auto()
    FAILED = auto()


def utc_now() -> datetime:
    return datetime.now(UTC)


class Document(Base):
    __tablename__ = "documents"

    id: Mapped[uuid.UUID] = mapped_column(Uuid, primary_key=True, default=uuid.uuid4)
    name: Mapped[str] = mapped_column(String, nullable=False)
    path_key: Mapped[str] = mapped_column(String, unique=True, nullable=False)
    display_path: Mapped[str] = mapped_column(String, nullable=False)
    extension: Mapped[str] = mapped_column(String, nullable=False)
    size_bytes: Mapped[int] = mapped_column(Integer, nullable=False)
    status: Mapped[DocumentStatus] = mapped_column(
        Enum(
            DocumentStatus,
            create_constraint=True,
            name="document_status",
            values_callable=lambda enum_class: [member.value for member in enum_class],
        ),
        nullable=False,
    )
    created_at: Mapped[datetime] = mapped_column(UtcDateTime, nullable=False, default=utc_now)
    modified_at_disk: Mapped[datetime] = mapped_column(UtcDateTime, nullable=False)
    tasks: Mapped[list[DocumentTask]] = relationship(
        "DocumentTask",
        back_populates="document",
        cascade="all, delete-orphan",
        passive_deletes=True,
    )

    def changed_on_disk(self, modified_at: datetime, size_bytes: int) -> bool:
        return self.modified_at_disk != modified_at or self.size_bytes != size_bytes

    def mark_stale(self, modified_at: datetime, size_bytes: int) -> None:
        """The file changed on disk; its indexes hold old content until they catch up."""
        self.status = DocumentStatus.STALE
        self.modified_at_disk = modified_at
        self.size_bytes = size_bytes

    def mark_missing(self) -> None:
        """The file is no longer at its path. Its rows, chunks and vectors are kept."""
        self.status = DocumentStatus.MISSING

    def reset_status(self) -> None:
        """Clear a stale or missing mark: nothing is wrong with the file on disk any more.

        NEW is the resting status, the one every document is created with. It says nothing
        about indexing; that is tracked per index on `IndexDocument`.
        """
        self.status = DocumentStatus.NEW


class Job(Base):
    __tablename__ = "jobs"

    id: Mapped[uuid.UUID] = mapped_column(Uuid, primary_key=True, default=uuid.uuid4)
    status: Mapped[JobStatus] = mapped_column(
        Enum(
            JobStatus,
            create_constraint=True,
            name="job_status",
            values_callable=lambda enum_class: [member.value for member in enum_class],
        ),
        nullable=False,
    )
    kind: Mapped[JobKind] = mapped_column(
        Enum(
            JobKind,
            create_constraint=True,
            name="job_kind",
            values_callable=lambda enum_class: [member.value for member in enum_class],
        ),
        nullable=False,
    )
    created_at: Mapped[datetime] = mapped_column(UtcDateTime, nullable=False, default=utc_now)
    started_at: Mapped[datetime | None] = mapped_column(UtcDateTime)
    finished_at: Mapped[datetime | None] = mapped_column(UtcDateTime)
    payload: Mapped[dict[str, object]] = mapped_column(JSON, nullable=False)
    error: Mapped[str | None] = mapped_column(String)
    tasks: Mapped[list[DocumentTask]] = relationship(
        "DocumentTask", back_populates="job", cascade="all, delete-orphan", passive_deletes=True
    )


class DocumentTask(Base):
    __tablename__ = "document_tasks"
    __table_args__ = (UniqueConstraint("job_id", "document_id"),)

    id: Mapped[uuid.UUID] = mapped_column(Uuid, primary_key=True, default=uuid.uuid4)
    job_id: Mapped[uuid.UUID] = mapped_column(
        Uuid, ForeignKey("jobs.id", ondelete="CASCADE"), nullable=False
    )
    document_id: Mapped[uuid.UUID] = mapped_column(
        Uuid, ForeignKey("documents.id", ondelete="CASCADE"), nullable=False
    )
    status: Mapped[DocumentTaskStatus] = mapped_column(
        Enum(
            DocumentTaskStatus,
            create_constraint=True,
            name="document_task_status",
            values_callable=lambda enum_class: [member.value for member in enum_class],
        ),
        nullable=False,
    )
    created_at: Mapped[datetime] = mapped_column(UtcDateTime, nullable=False, default=utc_now)
    started_at: Mapped[datetime | None] = mapped_column(UtcDateTime)
    finished_at: Mapped[datetime | None] = mapped_column(UtcDateTime)
    attempts: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    error: Mapped[str | None] = mapped_column(String)
    job: Mapped[Job] = relationship("Job", back_populates="tasks")
    document: Mapped[Document] = relationship("Document", back_populates="tasks")


class Index(Base):
    __tablename__ = "indexes"

    id: Mapped[uuid.UUID] = mapped_column(Uuid, primary_key=True, default=uuid.uuid4)
    name: Mapped[str] = mapped_column(String, nullable=False, unique=True)
    model_id: Mapped[uuid.UUID] = mapped_column(
        Uuid, ForeignKey("models.id", ondelete="RESTRICT"), nullable=False
    )
    chunk_max_tokens: Mapped[int] = mapped_column(Integer, nullable=False)
    created_at: Mapped[datetime] = mapped_column(UtcDateTime, nullable=False, default=utc_now)
    model: Mapped[Model] = relationship("Model", back_populates="indexes")


class IndexDocument(Base):
    __tablename__ = "index_documents"
    __table_args__ = (UniqueConstraint("index_id", "document_id"),)

    id: Mapped[uuid.UUID] = mapped_column(Uuid, primary_key=True, default=uuid.uuid4)
    index_id: Mapped[uuid.UUID] = mapped_column(
        Uuid, ForeignKey("indexes.id", ondelete="RESTRICT"), nullable=False
    )
    document_id: Mapped[uuid.UUID] = mapped_column(
        Uuid, ForeignKey("documents.id", ondelete="RESTRICT"), nullable=False
    )
    status: Mapped[IndexDocumentStatus] = mapped_column(
        Enum(
            IndexDocumentStatus,
            create_constraint=True,
            name="index_document_status",
            values_callable=lambda enum_class: [member.value for member in enum_class],
        ),
        nullable=False,
    )
    error: Mapped[str | None] = mapped_column(String)
    indexed_at: Mapped[datetime | None] = mapped_column(UtcDateTime)
    content_hash: Mapped[str | None] = mapped_column(String)
    chunk_count: Mapped[int | None] = mapped_column(Integer)
    index: Mapped[Index] = relationship("Index")
    document: Mapped[Document] = relationship("Document")


class Model(Base):
    __tablename__ = "models"
    __table_args__ = (UniqueConstraint("name", "revision"),)

    id: Mapped[uuid.UUID] = mapped_column(Uuid, primary_key=True, default=uuid.uuid4)
    name: Mapped[str] = mapped_column(String, nullable=False)
    dimensions: Mapped[int] = mapped_column(Integer, nullable=False)
    max_tokens: Mapped[int] = mapped_column(Integer, nullable=False)
    languages: Mapped[list[str]] = mapped_column(JSON, nullable=False)
    license: Mapped[str] = mapped_column(String, nullable=False)
    size_bytes: Mapped[int] = mapped_column(Integer, nullable=False)
    query_prefix: Mapped[str | None] = mapped_column(String)
    document_prefix: Mapped[str | None] = mapped_column(String)
    revision: Mapped[str] = mapped_column(String, nullable=False)
    is_builtin: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    added_at: Mapped[datetime] = mapped_column(UtcDateTime, nullable=False, default=utc_now)
    indexes: Mapped[list[Index]] = relationship("Index", back_populates="model")


class Chunk(Base):
    __tablename__ = "chunks"
    __table_args__ = (UniqueConstraint("index_id", "document_id", "ordinal"),)

    id: Mapped[uuid.UUID] = mapped_column(Uuid, primary_key=True, default=uuid.uuid4)
    document_id: Mapped[uuid.UUID] = mapped_column(
        Uuid, ForeignKey("documents.id", ondelete="RESTRICT"), nullable=False
    )
    index_id: Mapped[uuid.UUID] = mapped_column(
        Uuid, ForeignKey("indexes.id", ondelete="RESTRICT"), nullable=False
    )
    text: Mapped[str] = mapped_column(String, nullable=False)
    headings: Mapped[list[str]] = mapped_column(JSON, nullable=False)
    contextualized_text: Mapped[str] = mapped_column(String, nullable=False)
    ordinal: Mapped[int] = mapped_column(Integer, nullable=False)
    document: Mapped[Document] = relationship("Document")
    index: Mapped[Index] = relationship("Index")
