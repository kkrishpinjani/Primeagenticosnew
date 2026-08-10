"""Additive schema reconciliation.

`Base.metadata.create_all()` creates missing TABLES but never touches an
existing one, so adding a column to a model leaves older databases broken with
"no such column". That has bitten twice (crew.engine, workflow.engine).

This adds any column a model declares but the table lacks. It is deliberately
additive only — never drops, never retypes, never reorders — so it cannot lose
data. It is a stopgap for the MVP; Alembic takes over before production, where
renames and backfills need real migrations.
"""

import logging

from sqlalchemy import inspect, text
from sqlalchemy.engine import Engine
from sqlalchemy.exc import SQLAlchemyError

from app.db.session import Base

log = logging.getLogger(__name__)


def _sql_type(column, dialect) -> str:
    try:
        return column.type.compile(dialect=dialect)
    except Exception:  # noqa: BLE001 - fall back to a portable type
        return "VARCHAR(255)"


def _default_clause(column) -> str:
    """A literal DEFAULT so existing rows get a sensible value."""
    default = column.default
    if default is None or getattr(default, "is_callable", False):
        # Callable defaults (timestamps, generated ids) cannot be expressed as
        # a literal; leave the column nullable and let the app populate it.
        return ""

    value = getattr(default, "arg", None)
    if value is None:
        return ""
    if isinstance(value, bool):
        return f" DEFAULT {1 if value else 0}"
    if isinstance(value, (int, float)):
        return f" DEFAULT {value}"
    if isinstance(value, str):
        escaped = value.replace("'", "''")
        return f" DEFAULT '{escaped}'"
    return ""


def sync_schema(engine: Engine) -> list[str]:
    """Add missing columns. Returns a description of what changed."""
    applied: list[str] = []
    inspector = inspect(engine)
    existing_tables = set(inspector.get_table_names())

    for table in Base.metadata.sorted_tables:
        if table.name not in existing_tables:
            continue  # create_all handles brand-new tables

        present = {c["name"] for c in inspector.get_columns(table.name)}
        for column in table.columns:
            if column.name in present:
                continue

            ddl = (
                f'ALTER TABLE {table.name} ADD COLUMN {column.name} '
                f"{_sql_type(column, engine.dialect)}{_default_clause(column)}"
            )
            try:
                with engine.begin() as conn:
                    conn.execute(text(ddl))
                applied.append(f"{table.name}.{column.name}")
                log.info("Schema sync: added %s.%s", table.name, column.name)
            except SQLAlchemyError as exc:
                # A failure here must not stop the app booting; the specific
                # query that needs the column will surface a clear error.
                log.warning("Schema sync could not add %s.%s: %s", table.name, column.name, exc)

    if applied:
        log.info("Schema sync applied %d column(s): %s", len(applied), ", ".join(applied))
    return applied
