"""Shared pytest fixtures.

The engine in `app.db.session` is created at import time from
`settings.DATABASE_URL`, so the test database has to be chosen *before* any
application module is imported. That is why the environment is set at the very
top of this file, ahead of the app imports below.

Every test gets a fresh SQLite file, so tests cannot leak state into each other
and a failing test never leaves a poisoned database behind.
"""

import os
import tempfile
import uuid
from pathlib import Path

import pytest

# --- must happen before `app.*` is imported -------------------------------
_TEST_DB_DIR = Path(tempfile.gettempdir()) / "agenticos-tests"
_TEST_DB_DIR.mkdir(parents=True, exist_ok=True)
_TEST_DB = _TEST_DB_DIR / f"session-{uuid.uuid4().hex}.db"

os.environ["DATABASE_URL"] = f"sqlite:///{_TEST_DB.as_posix()}"
os.environ.setdefault("SEED_ON_STARTUP", "false")
# Deterministic costing regardless of the developer's local .env.
os.environ.setdefault("LLM_COST_PER_1K_TOKENS", "0.0")

# Django has to be initialised before anything imports a view or the URLconf.
# It comes after DATABASE_URL above on purpose: settings.py copies the
# environment into place with setdefault, so the SQLite value set here wins over
# whatever .env holds and the tests never touch the real MySQL database.
os.environ.setdefault("DJANGO_SETTINGS_MODULE", "config.settings")

import django  # noqa: E402

django.setup()

from app.db.session import Base, SessionLocal, engine  # noqa: E402
import app.models  # noqa: E402,F401  (registers every table on Base.metadata)


@pytest.fixture(scope="session", autouse=True)
def _database():
    """Create the schema once for the whole session, then clean up."""
    Base.metadata.create_all(bind=engine)
    yield
    engine.dispose()
    try:
        _TEST_DB.unlink(missing_ok=True)
    except OSError:
        # Windows can hold the handle briefly; a stray temp file is harmless.
        pass


@pytest.fixture()
def db():
    """A session per test, rolled back and emptied afterwards.

    Truncating rather than nesting in a transaction keeps the fixture honest:
    the services under test call `commit()` themselves, which would otherwise
    end an outer transaction and silently persist.
    """
    session = SessionLocal()
    try:
        yield session
    finally:
        session.rollback()
        # Delete children before parents so foreign keys stay satisfied.
        for table in reversed(Base.metadata.sorted_tables):
            session.execute(table.delete())
        session.commit()
        session.close()


@pytest.fixture()
def workflow_factory(db):
    """Builds a persisted workflow with a runnable graph."""
    from app.models.agent import public_id
    from app.models.workflow import Workflow

    def _make(name: str = "Test workflow", *, nodes=None, edges=None, **kwargs):
        wf = Workflow(
            workflow_id=public_id("wf"),
            name=name,
            description=kwargs.pop("description", ""),
            nodes=nodes
            if nodes is not None
            else [
                {
                    "id": "n1",
                    "type": "agenticNode",
                    "position": {"x": 0, "y": 0},
                    "data": {"kind": "trigger", "label": "Start"},
                },
                {
                    "id": "n2",
                    "type": "agenticNode",
                    "position": {"x": 200, "y": 0},
                    "data": {"kind": "end", "label": "Done"},
                },
            ],
            edges=edges if edges is not None else [{"id": "e1", "source": "n1", "target": "n2"}],
            **kwargs,
        )
        db.add(wf)
        db.commit()
        db.refresh(wf)
        return wf

    return _make


@pytest.fixture()
def execute_request():
    """The payload shape `workflow_executor.execute` expects."""

    def _make(text: str = "", trigger: str = "manual"):
        from app.schemas.workflow import ExecuteWorkflowRequest

        return ExecuteWorkflowRequest(input=text, trigger=trigger)

    return _make
