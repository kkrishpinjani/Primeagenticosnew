"""Tool catalogue and invocation.

The catalogue lives in the database; the behaviour lives in
`app.services.tools`. Execution is real — a Calculator call does arithmetic, a
SQL call queries the database, a Web Browser call fetches the page. Tools whose
backing system is not configured (SAP, SMTP, Slack) fail with the exact setting
required rather than returning an invented success.
"""

import logging
import time

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models.agent import Tool
from app.schemas.agent import ToolExecuteResult
from app.services.tools import registry as tool_registry

log = logging.getLogger(__name__)


class ToolLoader:
    # ------------------------------------------------------------ Catalogue
    def list_tools(self, db: Session) -> list[Tool]:
        return list(db.scalars(select(Tool).order_by(Tool.category, Tool.name)))

    def get(self, db: Session, tool_id: str) -> Tool | None:
        return db.scalar(select(Tool).where(Tool.tool_id == tool_id))

    def get_by_name(self, db: Session, name: str) -> Tool | None:
        return db.scalar(select(Tool).where(Tool.name == name))

    def get_many(self, db: Session, tool_ids: list[str]) -> list[Tool]:
        if not tool_ids:
            return []
        return list(db.scalars(select(Tool).where(Tool.tool_id.in_(tool_ids))))

    def has_implementation(self, name: str) -> bool:
        return name in tool_registry.TOOL_REGISTRY

    # ----------------------------------------------------------- Statistics
    def record_invocation(self, db: Session, tool_name: str, duration_ms: int) -> None:
        """Fold an observed call into the tool's rolling latency average."""
        tool = self.get_by_name(db, tool_name)
        if not tool:
            return
        total = tool.invocations * tool.avg_latency_ms + duration_ms
        tool.invocations += 1
        tool.avg_latency_ms = int(total / tool.invocations)
        db.commit()

    # ----------------------------------------------------------- Execution
    def execute(self, db: Session, tool: Tool, payload: dict) -> ToolExecuteResult:
        """Invoke a tool for real."""
        if tool.status == "Disabled":
            return ToolExecuteResult(
                success=False,
                output=None,
                durationMs=0,
                error=f"Tool '{tool.name}' is disabled.",
            )

        if not self.has_implementation(tool.name):
            return ToolExecuteResult(
                success=False,
                output=None,
                durationMs=0,
                error=f"No implementation is registered for '{tool.name}'.",
            )

        started = time.perf_counter()
        outcome = tool_registry.run_tool(tool.name, payload, db)
        elapsed = max(int((time.perf_counter() - started) * 1000), 1)

        self.record_invocation(db, tool.name, outcome.duration_ms or elapsed)

        # Health reflects what actually happened on the last call.
        new_health = "Healthy" if outcome.success else "Degraded"
        if tool.health != new_health:
            tool.health = new_health
            db.commit()

        return ToolExecuteResult(
            success=outcome.success,
            output=outcome.output,
            durationMs=outcome.duration_ms or elapsed,
            error=outcome.error,
        )

    def default_payload(self, tool: Tool) -> dict:
        """A sensible demo payload for the catalogue's 'Execute' button."""
        return {
            "Calculator": {"expression": "(84200 - 79000) / 79000 * 100"},
            "SQL Query": {"query": "SELECT name, status, executions FROM agents"},
            "REST Client": {"url": "https://httpbin.org/json", "method": "GET"},
            "Web Browser": {"url": "https://example.com"},
            "Document Parser": {"content": "Sample contract text for extraction."},
            "Python Sandbox": {"code": "print(sum(range(1, 101)))"},
            "Vector Search": {"query": "contract risk", "limit": 5},
        }.get(tool.name, {})


tool_loader = ToolLoader()
