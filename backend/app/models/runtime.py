"""Runtime observability: logs, trace spans and alerts.

These three tables are what turn a finished `WorkflowRun` into something you can
debug after the fact. The run row says *what* happened; these say *why*.

  RuntimeLog   ordered, human-readable narrative of one execution
  TraceSpan    parent/child timing tree — which step spent the time
  RuntimeAlert operational conditions worth a human's attention

All three key off `run_id` (the public id) rather than a foreign key, so a log
line outlives the run it describes and deleting a workflow cannot silently take
its diagnostics with it.
"""

from datetime import UTC, datetime

from sqlalchemy import Boolean, DateTime, Integer, JSON, String, Text
from sqlalchemy.orm import Mapped, mapped_column

from app.db.session import Base


def _utcnow() -> datetime:
    return datetime.now(UTC)


class RuntimeLog(Base):
    __tablename__ = "runtime_logs"

    id: Mapped[int] = mapped_column(primary_key=True)
    log_id: Mapped[str] = mapped_column(String(40), unique=True, index=True)
    run_id: Mapped[str] = mapped_column(String(40), index=True)

    # DEBUG | INFO | WARN | ERROR
    level: Mapped[str] = mapped_column(String(10), default="INFO", index=True)
    component: Mapped[str] = mapped_column(String(80), default="executor")
    message: Mapped[str] = mapped_column(Text, default="")
    details: Mapped[dict] = mapped_column(JSON, default=dict)

    created_at: Mapped[datetime] = mapped_column(DateTime, default=_utcnow, index=True)


class TraceSpan(Base):
    __tablename__ = "trace_spans"

    id: Mapped[int] = mapped_column(primary_key=True)
    span_id: Mapped[str] = mapped_column(String(40), unique=True, index=True)
    # Null for the root span covering the whole run.
    parent_span_id: Mapped[str | None] = mapped_column(String(40), nullable=True)
    run_id: Mapped[str] = mapped_column(String(40), index=True)

    operation: Mapped[str] = mapped_column(String(160), default="")
    component: Mapped[str] = mapped_column(String(80), default="executor")
    node_id: Mapped[str | None] = mapped_column(String(80), nullable=True)

    # Mirrors RunStatus so a span reads the same way as the run it belongs to.
    status: Mapped[str] = mapped_column(String(24), default="Running")
    duration_ms: Mapped[int] = mapped_column(Integer, default=0)
    span_metadata: Mapped[dict] = mapped_column(JSON, default=dict)

    started_at: Mapped[datetime] = mapped_column(DateTime, default=_utcnow, index=True)
    finished_at: Mapped[datetime | None] = mapped_column(DateTime, nullable=True)


class RuntimeAlert(Base):
    __tablename__ = "runtime_alerts"

    id: Mapped[int] = mapped_column(primary_key=True)
    alert_id: Mapped[str] = mapped_column(String(40), unique=True, index=True)

    # Info | Warning | Error | Critical
    severity: Mapped[str] = mapped_column(String(16), default="Warning", index=True)
    title: Mapped[str] = mapped_column(String(200), default="")
    description: Mapped[str] = mapped_column(Text, default="")
    source: Mapped[str] = mapped_column(String(80), default="runtime")

    # Stable identity for a recurring condition, so the same problem does not
    # raise a new alert on every evaluation pass.
    fingerprint: Mapped[str] = mapped_column(String(120), index=True, default="")

    run_id: Mapped[str | None] = mapped_column(String(40), nullable=True, index=True)
    workflow_id: Mapped[str | None] = mapped_column(String(40), nullable=True)

    acknowledged: Mapped[bool] = mapped_column(Boolean, default=False, index=True)
    acknowledged_by: Mapped[str | None] = mapped_column(String(160), nullable=True)
    acknowledged_at: Mapped[datetime | None] = mapped_column(DateTime, nullable=True)

    created_at: Mapped[datetime] = mapped_column(DateTime, default=_utcnow, index=True)
