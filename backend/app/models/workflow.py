"""Orchestration models: Workflow, WorkflowRun, Approval and the event log.

A workflow is stored as a node/edge graph (JSON) so the React Flow canvas and
the executor read the same definition — there is no second representation to
keep in sync.
"""

from datetime import UTC, datetime

from sqlalchemy import (
    Boolean,
    DateTime,
    ForeignKey,
    Integer,
    JSON,
    String,
    Text,
)
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.db.session import Base
from app.models.agent import public_id  # noqa: F401  (re-exported for callers)


def _utcnow() -> datetime:
    return datetime.now(UTC)


class Workflow(Base):
    __tablename__ = "workflows"

    id: Mapped[int] = mapped_column(primary_key=True)
    workflow_id: Mapped[str] = mapped_column(String(40), unique=True, index=True)
    name: Mapped[str] = mapped_column(String(160), nullable=False)
    description: Mapped[str] = mapped_column(Text, default="")

    # React Flow graph, persisted verbatim.
    nodes: Mapped[list] = mapped_column(JSON, default=list)
    edges: Mapped[list] = mapped_column(JSON, default=list)

    trigger: Mapped[str] = mapped_column(String(60), default="manual")
    status: Mapped[str] = mapped_column(String(20), default="Draft")  # Draft|Published|Archived
    is_enabled: Mapped[bool] = mapped_column(Boolean, default=True)
    # 'native'    = this app's graph walk (richest per-node trace)
    # 'langgraph' = real LangGraph StateGraph with checkpointed interrupts
    engine: Mapped[str] = mapped_column(String(20), default="native")

    executions: Mapped[int] = mapped_column(Integer, default=0)
    success_rate: Mapped[float] = mapped_column(Integer, default=100)
    avg_duration_ms: Mapped[int] = mapped_column(Integer, default=0)

    created_at: Mapped[datetime] = mapped_column(DateTime, default=_utcnow)
    updated_at: Mapped[datetime] = mapped_column(DateTime, default=_utcnow, onupdate=_utcnow)

    runs: Mapped[list["WorkflowRun"]] = relationship(
        back_populates="workflow", cascade="all, delete-orphan"
    )


class WorkflowRun(Base):
    __tablename__ = "workflow_runs"

    id: Mapped[int] = mapped_column(primary_key=True)
    run_id: Mapped[str] = mapped_column(String(40), unique=True, index=True)
    workflow_pk: Mapped[int] = mapped_column(
        ForeignKey("workflows.id", ondelete="CASCADE"), index=True
    )

    # Running | AwaitingApproval | Completed | Failed | Cancelled
    status: Mapped[str] = mapped_column(String(24), default="Running")
    trigger: Mapped[str] = mapped_column(String(60), default="manual")
    input: Mapped[str] = mapped_column(Text, default="")

    # Per-node execution records, appended as the graph is walked.
    steps: Mapped[list] = mapped_column(JSON, default=list)
    # Set while paused at an approval gate, so the run can resume from here.
    current_node: Mapped[str | None] = mapped_column(String(80), nullable=True)
    duration_ms: Mapped[int] = mapped_column(Integer, default=0)
    error: Mapped[str | None] = mapped_column(Text, nullable=True)

    started_at: Mapped[datetime] = mapped_column(DateTime, default=_utcnow)
    finished_at: Mapped[datetime | None] = mapped_column(DateTime, nullable=True)

    workflow: Mapped[Workflow] = relationship(back_populates="runs", lazy="joined")


class Approval(Base):
    __tablename__ = "approvals"

    id: Mapped[int] = mapped_column(primary_key=True)
    approval_id: Mapped[str] = mapped_column(String(40), unique=True, index=True)

    title: Mapped[str] = mapped_column(String(200), nullable=False)
    description: Mapped[str] = mapped_column(Text, default="")
    requester: Mapped[str] = mapped_column(String(160), default="System")
    category: Mapped[str] = mapped_column(String(60), default="Workflow")

    # Pending | Approved | Rejected | Escalated
    status: Mapped[str] = mapped_column(String(20), default="Pending", index=True)
    priority: Mapped[str] = mapped_column(String(20), default="Medium")  # Low|Medium|High|Critical
    risk_score: Mapped[int] = mapped_column(Integer, default=0)

    # Context the reviewer needs to decide, rendered as key/value in the UI.
    payload: Mapped[dict] = mapped_column(JSON, default=dict)

    # Links back to the paused run, if this gate came from a workflow.
    run_id: Mapped[str | None] = mapped_column(String(40), nullable=True, index=True)
    node_id: Mapped[str | None] = mapped_column(String(80), nullable=True)

    decided_by: Mapped[str | None] = mapped_column(String(160), nullable=True)
    decided_at: Mapped[datetime | None] = mapped_column(DateTime, nullable=True)
    decision_note: Mapped[str | None] = mapped_column(Text, nullable=True)

    sla_due_at: Mapped[datetime | None] = mapped_column(DateTime, nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime, default=_utcnow, index=True)


class EventRecord(Base):
    """Durable copy of the event stream — the live feed is in-memory."""

    __tablename__ = "event_records"

    id: Mapped[int] = mapped_column(primary_key=True)
    event_id: Mapped[str] = mapped_column(String(40), unique=True, index=True)
    channel: Mapped[str] = mapped_column(String(40), default="system", index=True)
    level: Mapped[str] = mapped_column(String(16), default="info")  # info|success|warning|error
    source: Mapped[str] = mapped_column(String(80), default="platform")
    message: Mapped[str] = mapped_column(Text, default="")
    meta: Mapped[dict] = mapped_column(JSON, default=dict)
    created_at: Mapped[datetime] = mapped_column(DateTime, default=_utcnow, index=True)
