from datetime import UTC, datetime

from sqlalchemy import DateTime, Dialect
from sqlalchemy.types import TypeDecorator


class UtcDateTime(TypeDecorator[datetime]):
    """A DateTime column that always stores UTC and always returns timezone-aware UTC.

    SQLite has no timezone support: a plain DateTime column drops the offset on write
    and returns naive datetimes on read, which JSON then sends without a 'Z'. This type
    converts to UTC on the way in and re-attaches UTC on the way out. The stored format
    is the same as a plain DateTime, so switching to it needs no migration.
    """

    impl = DateTime
    cache_ok = True

    def process_bind_param(self, value: datetime | None, dialect: Dialect) -> datetime | None:
        if value is None:
            return None
        if value.tzinfo is None:
            raise ValueError(f"Naive datetime {value!r} is ambiguous; pass a timezone-aware one.")
        return value.astimezone(UTC).replace(tzinfo=None)

    def process_result_value(self, value: datetime | None, dialect: Dialect) -> datetime | None:
        if value is None:
            return None
        return value.replace(tzinfo=UTC)
