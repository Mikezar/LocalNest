from collections.abc import Callable
from pathlib import Path

import pytest
from alembic import command
from alembic.autogenerate import compare_metadata
from alembic.config import Config
from alembic.migration import MigrationContext
from sqlalchemy import create_engine, inspect, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from localnest.db.base import Base
from localnest.db.engine import create_db_engine
from localnest.db.models import (
    Chunk,
    Document,
    DocumentStatus,
    Index,
    IndexDocument,
    IndexDocumentStatus,
    Model,
    utc_now,
)


@pytest.fixture
def database_url(tmp_path: Path, migrate: Callable[[str], None]) -> str:
    url = f"sqlite:///{(tmp_path / 'migrated.db').as_posix()}"
    migrate(url)
    return url


def test_migrations_create_the_schema_the_models_describe(database_url: str) -> None:
    engine = create_engine(database_url)
    with engine.connect() as connection:
        differences = compare_metadata(MigrationContext.configure(connection), Base.metadata)
    engine.dispose()

    assert differences == []


def test_document_status_check_matches_the_enum(database_url: str) -> None:
    # Autogenerate cannot see enum value changes, so check the constraint directly.
    engine = create_engine(database_url)
    checks = inspect(engine).get_check_constraints("documents")
    engine.dispose()

    (status_check,) = [check for check in checks if check["name"] == "document_status"]
    for value in ["new", "indexed", "stale", "failed", "missing"]:
        assert f"'{value}'" in status_check["sqltext"]
    assert "'pending'" not in status_check["sqltext"]


def test_job_kind_check_matches_the_enum(database_url: str) -> None:
    engine = create_engine(database_url)
    checks = inspect(engine).get_check_constraints("jobs")
    engine.dispose()

    (kind_check,) = [check for check in checks if check["name"] == "job_kind"]
    for value in ["scan", "index", "sync"]:
        assert f"'{value}'" in kind_check["sqltext"]


def test_index_document_status_check_matches_the_enum(database_url: str) -> None:
    engine = create_engine(database_url)
    checks = inspect(engine).get_check_constraints("index_documents")
    engine.dispose()

    (status_check,) = [check for check in checks if check["name"] == "index_document_status"]
    for value in ["pending", "indexed", "failed"]:
        assert f"'{value}'" in status_check["sqltext"]


@pytest.mark.parametrize("child", ["index_document", "chunk"])
@pytest.mark.parametrize("parent", ["index", "document"])
def test_indexed_rows_block_deleting_their_index_or_document(
    database_url: str, child: str, parent: str
) -> None:
    # Deletes must go through the services, which also clean up Qdrant.
    engine = create_db_engine(database_url)
    with Session(engine) as session:
        model = session.scalars(select(Model)).first()
        assert model is not None
        index = Index(name="idx", model_id=model.id, chunk_max_tokens=128)
        document = Document(
            name="a.txt",
            path_key="c:/a.txt",
            display_path="C:\\a.txt",
            extension=".txt",
            size_bytes=1,
            status=DocumentStatus.NEW,
            modified_at_disk=utc_now(),
        )
        session.add_all([index, document])
        session.flush()
        if child == "index_document":
            session.add(
                IndexDocument(
                    index_id=index.id, document_id=document.id, status=IndexDocumentStatus.PENDING
                )
            )
        else:
            session.add(
                Chunk(
                    index_id=index.id,
                    document_id=document.id,
                    text="a",
                    headings=[],
                    contextualized_text="a",
                    ordinal=0,
                )
            )
        session.commit()

        session.delete(index if parent == "index" else document)
        with pytest.raises(IntegrityError):
            session.commit()
    engine.dispose()


def test_migrations_downgrade_to_base(
    database_url: str, alembic_config: Callable[[str], Config]
) -> None:
    command.downgrade(alembic_config(database_url), "base")

    engine = create_engine(database_url)
    tables = set(inspect(engine).get_table_names())
    engine.dispose()

    assert tables <= {"alembic_version"}
