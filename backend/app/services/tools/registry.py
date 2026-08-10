"""Tool registry: maps a catalogue tool to a callable plus the JSON schema the
model sees when deciding which tool to invoke."""

import logging
import time
from dataclasses import dataclass
from typing import Any, Callable

from sqlalchemy.orm import Session

from app.services.tools import implementations as impl

log = logging.getLogger(__name__)


@dataclass
class ToolSpec:
    """One executable tool."""

    key: str
    fn: Callable[..., dict]
    description: str
    parameters: dict
    #

    # True when the tool needs the DB session passed through.
    needs_db: bool = False
    configured: bool = True


@dataclass
class ToolOutcome:
    success: bool
    output: Any
    duration_ms: int
    error: str | None = None


def _schema(properties: dict, required: list[str]) -> dict:
    return {"type": "object", "properties": properties, "required": required}


# Keyed by the catalogue tool NAME as seeded, so a Tool row maps straight to
# an implementation without another lookup table.
TOOL_REGISTRY: dict[str, ToolSpec] = {
    "Calculator": ToolSpec(
        key="calculator",
        fn=impl.calculator,
        description="Evaluate an arithmetic expression and return the numeric result.",
        parameters=_schema(
            {
                "expression": {
                    "type": "string",
                    "description": "Arithmetic only, e.g. '(84200 - 79000) / 79000 * 100'",
                }
            },
            ["expression"],
        ),
    ),
    "SQL Query": ToolSpec(
        key="sql_query",
        fn=impl.sql_query,
        needs_db=True,
        # Superseded by `describe()`, which lists the tables that actually
        # exist. This text is only what the Tools catalogue page shows.
        description="Run a read-only SQL SELECT against the platform database.",
        parameters=_schema(
            {"query": {"type": "string", "description": "A SELECT statement."}},
            ["query"],
        ),
    ),
    "REST Client": ToolSpec(
        key="rest_client",
        fn=impl.rest_client,
        description="Make an HTTP request to a URL and return the response.",
        parameters=_schema(
            {
                "url": {"type": "string", "description": "Full URL including scheme."},
                "method": {"type": "string", "description": "GET, POST, PUT, PATCH or DELETE."},
                "body": {"type": "object", "description": "Optional JSON request body."},
            },
            ["url"],
        ),
    ),
    "Web Browser": ToolSpec(
        key="web_browser",
        fn=impl.web_browser,
        description="Fetch a web page and return its readable text content.",
        parameters=_schema(
            {"url": {"type": "string", "description": "Page URL to retrieve."}},
            ["url"],
        ),
    ),
    "Document Parser": ToolSpec(
        key="document_parser",
        fn=impl.document_parser,
        description="Extract text from a PDF, DOCX or text file on disk, or from inline content.",
        parameters=_schema(
            {
                "path": {"type": "string", "description": "Absolute path to the file."},
                "content": {"type": "string", "description": "Inline text instead of a path."},
            },
            [],
        ),
    ),
    "Python Sandbox": ToolSpec(
        key="python_sandbox",
        fn=impl.python_sandbox,
        description=(
            "Execute a short Python script in an isolated subprocess and return "
            "stdout. Print the result — return values are not captured."
        ),
        parameters=_schema(
            {
                "code": {"type": "string", "description": "Python source to run."},
                "timeout": {"type": "integer", "description": "Seconds, max 30."},
            },
            ["code"],
        ),
    ),
    "Vector Search": ToolSpec(
        key="vector_search",
        fn=impl.vector_search,
        needs_db=True,
        description="Semantic similarity search over the platform's stored memories.",
        parameters=_schema(
            {
                "query": {"type": "string", "description": "Natural-language search text."},
                "limit": {"type": "integer", "description": "How many results, default 5."},
            },
            ["query"],
        ),
    ),
    "Email Dispatch": ToolSpec(
        key="email_dispatch",
        fn=impl.email_dispatch,
        configured=False,
        description="Send an email. Requires SMTP configuration.",
        parameters=_schema(
            {
                "to": {"type": "string"},
                "subject": {"type": "string"},
                "body": {"type": "string"},
            },
            ["to", "subject", "body"],
        ),
    ),
    "Slack Notify": ToolSpec(
        key="slack_notify",
        fn=impl.slack_notify,
        configured=False,
        description="Post a message to a Slack channel. Requires a bot token.",
        parameters=_schema(
            {"channel": {"type": "string"}, "message": {"type": "string"}},
            ["channel", "message"],
        ),
    ),
    "SAP Connector": ToolSpec(
        key="sap_connector",
        fn=impl.sap_connector,
        configured=False,
        description="Read or write SAP business objects. Requires SAP credentials.",
        parameters=_schema(
            {"objectType": {"type": "string"}, "objectId": {"type": "string"}},
            ["objectType"],
        ),
    ),
}


# Tables an operator actually asks questions about. These get full column
# detail; everything else is listed by name only. Dumping all 17 tables with
# every column measurably degraded a 7B model — it lost track of which table it
# was in and wandered into unrelated ones — so the detail is spent where it pays.
_CORE_TABLES = ("agents", "agent_runs", "workflows", "workflow_runs", "approvals", "tools")


def _sql_description() -> str:
    """Describe the SQL tool against the schema that actually exists.

    Read off the mapped metadata rather than a hand-written list, so this can
    never drift. Without a table list a model invents business tables
    (`vendor_contracts`, `invoices`) and burns its whole tool budget finding
    out they do not exist; without columns it invents `agent_id` where the
    column is `agent_pk`. Both need answering, but briefly.
    """
    import app.models  # noqa: F401 - registers every table on the metadata
    from app.db.session import Base

    tables = Base.metadata.tables
    core = "; ".join(
        f"{name}({', '.join(c.name for c in tables[name].columns)})"
        for name in _CORE_TABLES
        if name in tables
    )
    others = ", ".join(sorted(set(tables) - set(_CORE_TABLES)))
    return (
        "Run a read-only SQL SELECT against the platform database. "
        f"Main tables: {core}. "
        f"Also present, less commonly needed: {others}. "
        "Those are the ONLY tables — this database holds the platform's own "
        "operational records and contains no business data (no invoices, "
        "contracts, vendors or customers). Note `agent_runs.agent_pk` joins to "
        "`agents.id`, and `agents.success_rate` is already a percentage. "
        "If a question cannot be answered from these tables, say so instead of "
        "guessing names."
    )


def describe(spec: ToolSpec) -> str:
    """The description a model should see. Every engine must go through this."""
    return _sql_description() if spec.key == "sql_query" else spec.description


def tool_schema(tool_name: str) -> dict | None:
    """The function-calling schema a model sees for this tool."""
    spec = TOOL_REGISTRY.get(tool_name)
    if not spec:
        return None
    return {
        "type": "function",
        "function": {
            "name": spec.key,
            "description": describe(spec),
            "parameters": spec.parameters,
        },
    }


def spec_by_key(key: str) -> tuple[str, ToolSpec] | None:
    """Reverse lookup: the model calls by `key`, we hold specs by display name."""
    for name, spec in TOOL_REGISTRY.items():
        if spec.key == key:
            return name, spec
    return None


def run_tool(tool_name: str, arguments: dict, db: Session | None = None) -> ToolOutcome:
    """Execute a tool by catalogue name. Never raises — failure is data."""
    started = time.perf_counter()
    spec = TOOL_REGISTRY.get(tool_name)

    def elapsed() -> int:
        return max(int((time.perf_counter() - started) * 1000), 1)

    if not spec:
        return ToolOutcome(False, None, elapsed(), f"No implementation for tool '{tool_name}'")

    kwargs = dict(arguments)
    if spec.needs_db:
        if db is None:
            return ToolOutcome(False, None, elapsed(), f"{tool_name} requires a database session")
        kwargs["db"] = db

    try:
        return ToolOutcome(True, spec.fn(**kwargs), elapsed())
    except TypeError as exc:
        # Usually the model supplied the wrong argument names.
        return ToolOutcome(False, None, elapsed(), f"Invalid arguments for {tool_name}: {exc}")
    except Exception as exc:  # noqa: BLE001 - reported to the agent as a failed call
        return ToolOutcome(False, None, elapsed(), str(exc))
