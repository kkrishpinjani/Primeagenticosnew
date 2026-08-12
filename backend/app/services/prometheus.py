"""Prometheus exposition.

The text format is stable and trivial to emit, so this writes it directly rather
than taking on `prometheus_client` as a dependency. The metrics are read from
the database on scrape — this platform's counters already live there, and a
scrape every 15s is far cheaper than maintaining a parallel in-memory registry
that would reset on every restart and disagree with the UI.

Format reference: `# HELP`, `# TYPE`, then `name{labels} value` per line.
"""

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.models.agent import Agent, AgentRun, Tool
from app.models.knowledge import KnowledgeDocument
from app.models.memory import MemoryEntry
from app.models.platform import MCPServer
from app.models.runtime import RuntimeAlert
from app.models.workflow import Approval, Workflow, WorkflowRun

# Prefix keeps our series distinct in a shared Prometheus instance.
NS = "agenticos"


def _escape(value: str) -> str:
    """Label values may not contain a raw backslash, quote or newline."""
    return value.replace("\\", "\\\\").replace('"', '\\"').replace("\n", " ")


class _Writer:
    def __init__(self) -> None:
        self._lines: list[str] = []
        self._declared: set[str] = set()

    def metric(
        self,
        name: str,
        value: float | int,
        *,
        help_text: str,
        metric_type: str = "gauge",
        labels: dict[str, str] | None = None,
    ) -> None:
        full = f"{NS}_{name}"
        # HELP/TYPE are declared once per metric family, before its samples.
        if full not in self._declared:
            self._lines.append(f"# HELP {full} {help_text}")
            self._lines.append(f"# TYPE {full} {metric_type}")
            self._declared.add(full)

        if labels:
            rendered = ",".join(f'{k}="{_escape(str(v))}"' for k, v in sorted(labels.items()))
            self._lines.append(f"{full}{{{rendered}}} {value}")
        else:
            self._lines.append(f"{full} {value}")

    def render(self) -> str:
        # The exposition format requires a trailing newline.
        return "\n".join(self._lines) + "\n"


def _count(db: Session, model, *where) -> int:
    stmt = select(func.count()).select_from(model)
    for clause in where:
        stmt = stmt.where(clause)
    return db.scalar(stmt) or 0


def render_metrics(db: Session) -> str:
    """Build the full exposition payload for one scrape."""
    w = _Writer()

    # ---------------------------------------------------------- Workflows
    w.metric(
        "workflows_total",
        _count(db, Workflow),
        help_text="Workflows defined on the platform.",
    )

    runs = list(db.scalars(select(WorkflowRun)))
    by_status: dict[str, int] = {}
    for run in runs:
        by_status[run.status] = by_status.get(run.status, 0) + 1

    for state in (
        "Running", "Paused", "AwaitingApproval", "Completed", "Failed", "Cancelled",
    ):
        w.metric(
            "workflow_runs_total",
            by_status.get(state, 0),
            help_text="Workflow runs by terminal or current status.",
            metric_type="counter",
            labels={"status": state},
        )

    durations = [r.duration_ms for r in runs if r.duration_ms]
    w.metric(
        "workflow_run_duration_ms_avg",
        int(sum(durations) / len(durations)) if durations else 0,
        help_text="Mean wall-clock duration of recorded workflow runs.",
    )

    # Tokens and tool calls are recorded per step by the executor.
    tokens = sum(int(s.get("tokens") or 0) for r in runs for s in (r.steps or []))
    tool_calls = sum(int(s.get("toolCalls") or 0) for r in runs for s in (r.steps or []))
    w.metric(
        "llm_tokens_total", tokens,
        help_text="LLM tokens consumed by workflow executions.", metric_type="counter",
    )
    w.metric(
        "tool_invocations_total", tool_calls,
        help_text="Tool invocations made by workflow executions.", metric_type="counter",
    )

    # ---------------------------------------------------------- Approvals
    for state in ("Pending", "Approved", "Rejected", "Escalated"):
        w.metric(
            "approvals_total",
            _count(db, Approval, Approval.status == state),
            help_text="Human approval requests by status.",
            labels={"status": state},
        )

    # ------------------------------------------------------------- Agents
    w.metric("agents_total", _count(db, Agent), help_text="Registered agents.")
    w.metric(
        "agent_runs_total", _count(db, AgentRun),
        help_text="Agent executions recorded.", metric_type="counter",
    )
    w.metric("tools_total", _count(db, Tool), help_text="Tools in the catalogue.")

    # ------------------------------------------------------------ Runtime
    w.metric(
        "alerts_open",
        _count(db, RuntimeAlert, RuntimeAlert.acknowledged.is_(False)),
        help_text="Unacknowledged runtime alerts.",
    )
    for severity in ("Info", "Warning", "Error", "Critical"):
        w.metric(
            "alerts_open_by_severity",
            _count(
                db,
                RuntimeAlert,
                RuntimeAlert.acknowledged.is_(False),
                RuntimeAlert.severity == severity,
            ),
            help_text="Unacknowledged runtime alerts by severity.",
            labels={"severity": severity},
        )

    # ---------------------------------------------------------- Knowledge
    w.metric(
        "memories_total", _count(db, MemoryEntry),
        help_text="Records in the memory store.",
    )
    w.metric(
        "memories_embedded",
        _count(db, MemoryEntry, MemoryEntry.embedded.is_(True)),
        help_text="Memory records with a vector in the index. A gap against "
        "memories_total means those records are invisible to retrieval.",
    )
    w.metric(
        "documents_total", _count(db, KnowledgeDocument),
        help_text="Documents ingested into knowledge bases.",
    )
    w.metric(
        "documents_failed",
        _count(db, KnowledgeDocument, KnowledgeDocument.status == "Failed"),
        help_text="Documents that did not finish indexing.",
    )

    # ---------------------------------------------------------------- MCP
    w.metric(
        "mcp_servers_connected",
        _count(db, MCPServer, MCPServer.status == "Connected"),
        help_text="MCP servers currently reachable.",
    )

    return w.render()
