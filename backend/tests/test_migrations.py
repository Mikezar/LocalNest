from collections.abc import Callable
from pathlib import Path

import pytest
from alembic import command
from alembic.autogenerate import compare_metadata
from alembic.config import Config
from alembic.migration import MigrationContext
from sqlalchemy import create_engine, inspect

from localnest.db.base import Base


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


def test_migrations_downgrade_to_base(
    database_url: str, alembic_config: Callable[[str], Config]
) -> None:
    command.downgrade(alembic_config(database_url), "base")

    engine = create_engine(database_url)
    tables = set(inspect(engine).get_table_names())
    engine.dispose()

    assert tables <= {"alembic_version"}
