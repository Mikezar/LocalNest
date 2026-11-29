from collections.abc import Callable, Iterator
from pathlib import Path

import pytest
from alembic import command
from alembic.config import Config
from sqlalchemy.orm import Session, sessionmaker

from localnest.db.base import Base
from localnest.db.engine import create_db_engine, create_session_factory

MIGRATIONS_DIR = Path(__file__).resolve().parents[1] / "migrations"


@pytest.fixture
def session_factory(tmp_path: Path) -> Iterator[sessionmaker[Session]]:
    """A fresh SQLite file database with all tables, using the app's engine settings."""
    engine = create_db_engine(f"sqlite:///{(tmp_path / 'test.db').as_posix()}")
    Base.metadata.create_all(engine)
    yield create_session_factory(engine)
    engine.dispose()


@pytest.fixture
def session(session_factory: sessionmaker[Session]) -> Iterator[Session]:
    with session_factory() as session:
        yield session


@pytest.fixture
def alembic_config() -> Callable[[str], Config]:
    """Builds an Alembic config for a database URL, bypassing alembic.ini."""

    def build(database_url: str) -> Config:
        # No ini file, so env.py does not reconfigure logging during the test run.
        config = Config()
        config.set_main_option("script_location", str(MIGRATIONS_DIR))
        config.set_main_option("sqlalchemy.url", database_url)
        return config

    return build


@pytest.fixture
def migrate(alembic_config: Callable[[str], Config]) -> Callable[[str], None]:
    """Upgrades the database at the given URL to the latest migration."""

    def upgrade(database_url: str) -> None:
        command.upgrade(alembic_config(database_url), "head")

    return upgrade
