from pathlib import Path

from alembic import command
from alembic.config import Config

MIGRATIONS_DIR = Path(__file__).resolve().parents[3] / "migrations"


def upgrade_to_head(database_url: str) -> None:
    """Apply all pending Alembic migrations, so a fresh clone needs no manual step.

    Built without alembic.ini on purpose: with an ini file, env.py calls fileConfig(),
    which would replace the app's logging configuration.
    """
    config = Config()
    config.set_main_option("script_location", str(MIGRATIONS_DIR))
    config.set_main_option("sqlalchemy.url", database_url)
    command.upgrade(config, "head")
