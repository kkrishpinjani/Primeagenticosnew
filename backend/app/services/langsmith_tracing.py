"""LangSmith tracing.

LangChain, LangGraph and DeepAgents all emit traces through the same client, so
enabling it is a matter of setting the right environment variables before those
runtimes are constructed. Nothing here fabricates a trace: with no API key the
status endpoint says so plainly and runs proceed untraced.
"""

import logging
import os

from app.core.config import settings

log = logging.getLogger(__name__)

_configured = False


def configure() -> bool:
    """Enable tracing if a key is present. Safe to call repeatedly."""
    global _configured

    if not settings.LANGSMITH_API_KEY:
        # Explicitly off, so a stale shell variable cannot silently enable
        # tracing and start shipping prompts to a project nobody expects.
        os.environ["LANGCHAIN_TRACING_V2"] = "false"
        os.environ.pop("LANGSMITH_TRACING", None)
        return False

    os.environ["LANGCHAIN_TRACING_V2"] = "true"
    os.environ["LANGSMITH_TRACING"] = "true"
    os.environ["LANGCHAIN_API_KEY"] = settings.LANGSMITH_API_KEY
    os.environ["LANGSMITH_API_KEY"] = settings.LANGSMITH_API_KEY
    os.environ["LANGCHAIN_ENDPOINT"] = settings.LANGSMITH_ENDPOINT
    os.environ["LANGSMITH_ENDPOINT"] = settings.LANGSMITH_ENDPOINT
    os.environ["LANGCHAIN_PROJECT"] = settings.LANGSMITH_PROJECT
    os.environ["LANGSMITH_PROJECT"] = settings.LANGSMITH_PROJECT

    if not _configured:
        log.info("LangSmith tracing enabled — project '%s'", settings.LANGSMITH_PROJECT)
        _configured = True
    return True


def status() -> dict:
    """Reachability, not just 'is a key set'."""
    if not settings.LANGSMITH_API_KEY:
        return {
            "name": "langsmith",
            "configured": False,
            "enabled": False,
            "detail": (
                "Set LANGSMITH_API_KEY in backend/.env to trace every LangChain, "
                "LangGraph and DeepAgents run. Runs work without it, just untraced."
            ),
        }

    configure()
    try:
        from langsmith import Client

        client = Client(
            api_key=settings.LANGSMITH_API_KEY, api_url=settings.LANGSMITH_ENDPOINT
        )
        # Cheap authenticated call to prove the key actually works.
        list(client.list_projects(limit=1))
        return {
            "name": "langsmith",
            "configured": True,
            "enabled": True,
            "reachable": True,
            "project": settings.LANGSMITH_PROJECT,
            "detail": f"Tracing to project '{settings.LANGSMITH_PROJECT}'.",
        }
    except Exception as exc:  # noqa: BLE001 - reported, never raised
        return {
            "name": "langsmith",
            "configured": True,
            "enabled": False,
            "reachable": False,
            "detail": f"Key set but LangSmith rejected it or is unreachable: {exc}",
        }


def run_metadata(engine: str, **extra) -> dict:
    """Tags attached to a traced run so it is findable in LangSmith."""
    return {
        "metadata": {
            "app": settings.APP_NAME,
            "engine": engine,
            "environment": settings.ENVIRONMENT,
            **extra,
        },
        "tags": [settings.APP_NAME.lower(), engine],
    }
