"""Runtime models: Tool, Agent, Crew and execution history.

Public identifiers (`agent_id`, `tool_id`, `crew_id`) are opaque strings kept
separate from the integer primary keys — the API and UI only ever see the
string form, so rows can move between environments without renumbering.
"""

import secrets
from datetime import UTC, datetime

from sqlalchemy import (
    Boolean,
    Column,
    DateTime,
    Float,
    ForeignKey,
    Integer,
    String,
    Table,
    Text,
)
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.db.session import Base


def _utcnow() -> datetime:
    return datetime.now(UTC)


def public_id(prefix: str) -> str:
    return f"{prefix}_{secrets.token_hex(4)}"


# Agents ↔ Tools, many-to-many.
agent_tools = Table(
    "agent_tools",
    Base.metadata,
    Column("agent_id", ForeignKey("agents.id", ondelete="CASCADE"), primary_key=True),
    Column("tool_id", ForeignKey("tools.id", ondelete="CASCADE"), primary_key=True),
)


class Tool(Base):
    __tablename__ = "tools"

    id: Mapped[int] = mapped_column(primary_key=True)
    tool_id: Mapped[str] = mapped_column(String(40), unique=True, index=True)
    name: Mapped[str] = mapped_column(String(120), nullable=False)
    description: Mapped[str] = mapped_column(Text, default="")
    category: Mapped[str] = mapped_column(String(60), default="General")
    version: Mapped[str] = mapped_column(String(20), default="1.0.0")
    status: Mapped[str] = mapped_column(String(20), default="Loaded")  # Loaded|Disabled|Failed
    health: Mapped[str] = mapped_column(String(20), default="Healthy")  # Healthy|Degraded|Down
    icon: Mapped[str] = mapped_column(String(40), default="build")
    docs_url: Mapped[str | None] = mapped_column(String(500), nullable=True)
    invocations: Mapped[int] = mapped_column(Integer, default=0)
    avg_latency_ms: Mapped[int] = mapped_column(Integer, default=0)
    created_at: Mapped[datetime] = mapped_column(DateTime, default=_utcnow)

    agents: Mapped[list["Agent"]] = relationship(secondary=agent_tools, back_populates="tools")


class Agent(Base):
    __tablename__ = "agents"

    id: Mapped[int] = mapped_column(primary_key=True)
    agent_id: Mapped[str] = mapped_column(String(40), unique=True, index=True)
    name: Mapped[str] = mapped_column(String(140), nullable=False)
    description: Mapped[str] = mapped_column(Text, default="")
    role: Mapped[str] = mapped_column(String(120), default="Specialist")

    llm_provider: Mapped[str] = mapped_column(String(40), default="anthropic")
    llm_model: Mapped[str] = mapped_column(String(80), default="claude-sonnet-5")
    temperature: Mapped[float] = mapped_column(Float, default=0.3)
    max_tokens: Mapped[int] = mapped_column(Integer, default=4096)
    system_prompt: Mapped[str] = mapped_column(Text, default="")

    status: Mapped[str] = mapped_column(String(20), default="Ready")  # Ready|Running|Disabled|Failed
    # native | langchain | deepagents — which runtime executes this agent.
    engine: Mapped[str] = mapped_column(String(20), default="native")
    memory_enabled: Mapped[bool] = mapped_column(Boolean, default=True)
    graphrag_enabled: Mapped[bool] = mapped_column(Boolean, default=False)

    executions: Mapped[int] = mapped_column(Integer, default=0)
    avg_duration_ms: Mapped[int] = mapped_column(Integer, default=0)
    success_rate: Mapped[float] = mapped_column(Float, default=100.0)

    created_at: Mapped[datetime] = mapped_column(DateTime, default=_utcnow)
    updated_at: Mapped[datetime] = mapped_column(DateTime, default=_utcnow, onupdate=_utcnow)

    tools: Mapped[list[Tool]] = relationship(
        secondary=agent_tools, back_populates="agents", lazy="selectin"
    )
    runs: Mapped[list["AgentRun"]] = relationship(
        back_populates="agent", cascade="all, delete-orphan"
    )

    @property
    def tool_count(self) -> int:
        return len(self.tools)


class CrewMember(Base):
    __tablename__ = "crew_members"

    id: Mapped[int] = mapped_column(primary_key=True)
    crew_pk: Mapped[int] = mapped_column(ForeignKey("crews.id", ondelete="CASCADE"))
    agent_pk: Mapped[int] = mapped_column(ForeignKey("agents.id", ondelete="CASCADE"))
    role: Mapped[str] = mapped_column(String(120), default="Worker")
    position: Mapped[int] = mapped_column(Integer, default=0)

    crew: Mapped["Crew"] = relationship(back_populates="members")
    agent: Mapped[Agent] = relationship(lazy="joined")


class Crew(Base):
    __tablename__ = "crews"

    id: Mapped[int] = mapped_column(primary_key=True)
    crew_id: Mapped[str] = mapped_column(String(40), unique=True, index=True)
    name: Mapped[str] = mapped_column(String(140), nullable=False)
    description: Mapped[str] = mapped_column(Text, default="")

    manager_pk: Mapped[int | None] = mapped_column(ForeignKey("agents.id"), nullable=True)
    execution_order: Mapped[str] = mapped_column(String(20), default="sequential")
    # 'native' = this app's orchestrator (supports mid-run approval gates).
    # 'crewai' = the real CrewAI library, run in an isolated sidecar process.
    engine: Mapped[str] = mapped_column(String(20), default="native")
    shared_memory: Mapped[bool] = mapped_column(Boolean, default=True)
    workflow_binding: Mapped[str | None] = mapped_column(String(140), nullable=True)

    status: Mapped[str] = mapped_column(String(20), default="Idle")  # Idle|Running|Paused|Failed
    executions: Mapped[int] = mapped_column(Integer, default=0)

    created_at: Mapped[datetime] = mapped_column(DateTime, default=_utcnow)
    updated_at: Mapped[datetime] = mapped_column(DateTime, default=_utcnow, onupdate=_utcnow)

    manager: Mapped[Agent | None] = relationship(lazy="joined", foreign_keys=[manager_pk])
    members: Mapped[list[CrewMember]] = relationship(
        back_populates="crew",
        cascade="all, delete-orphan",
        order_by="CrewMember.position",
        lazy="selectin",
    )
    tasks: Mapped[list["CrewTask"]] = relationship(
        back_populates="crew",
        cascade="all, delete-orphan",
        order_by="CrewTask.position",
        lazy="selectin",
    )


class CrewTask(Base):
    """A reusable task template for one crew member.

    Real CrewAI's own object model has explicit Tasks (description +
    expected output), unlike this app's original crew loop, which synthesised
    a task string at run time from the brief and the member's role. A task
    row here is an *optional* override: when a member has no `CrewTask`, both
    engines fall back to the original synthesised behaviour untouched.
    """

    __tablename__ = "crew_tasks"

    id: Mapped[int] = mapped_column(primary_key=True)
    task_id: Mapped[str] = mapped_column(String(40), unique=True, index=True)
    crew_pk: Mapped[int] = mapped_column(ForeignKey("crews.id", ondelete="CASCADE"))
    agent_pk: Mapped[int | None] = mapped_column(ForeignKey("agents.id"), nullable=True)

    name: Mapped[str] = mapped_column(String(140), nullable=False)
    description: Mapped[str] = mapped_column(Text, default="")
    expected_output: Mapped[str] = mapped_column(Text, default="")
    position: Mapped[int] = mapped_column(Integer, default=0)

    created_at: Mapped[datetime] = mapped_column(DateTime, default=_utcnow)
    updated_at: Mapped[datetime] = mapped_column(DateTime, default=_utcnow, onupdate=_utcnow)

    crew: Mapped[Crew] = relationship(back_populates="tasks")
    agent: Mapped[Agent | None] = relationship(lazy="joined")


class AgentRun(Base):
    """One execution of an agent — powers run history and the monitoring feed."""

    __tablename__ = "agent_runs"

    id: Mapped[int] = mapped_column(primary_key=True)
    run_id: Mapped[str] = mapped_column(String(40), unique=True, index=True)
    agent_pk: Mapped[int] = mapped_column(ForeignKey("agents.id", ondelete="CASCADE"))

    input: Mapped[str] = mapped_column(Text, default="")
    output: Mapped[str] = mapped_column(Text, default="")
    success: Mapped[bool] = mapped_column(Boolean, default=True)
    duration_ms: Mapped[int] = mapped_column(Integer, default=0)
    tool_calls: Mapped[int] = mapped_column(Integer, default=0)
    tokens_used: Mapped[int] = mapped_column(Integer, default=0)
    # Split is only known on the native engine, which reads it straight off the
    # provider response. Left null on langchain/deepagents rather than guessed.
    prompt_tokens: Mapped[int | None] = mapped_column(Integer, nullable=True)
    completion_tokens: Mapped[int | None] = mapped_column(Integer, nullable=True)
    error: Mapped[str | None] = mapped_column(Text, nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime, default=_utcnow, index=True)

    # Null for a run started directly (Agent Studio "Execute"). Set to
    # "workflow:<run_id>" or "crew:<crew_id>" when this run was spawned as a
    # step of something larger, so the Observability Center can fold it into
    # the parent's trace instead of double-counting it as its own.
    triggered_by: Mapped[str | None] = mapped_column(String(80), nullable=True, index=True)

    agent: Mapped[Agent] = relationship(back_populates="runs")
