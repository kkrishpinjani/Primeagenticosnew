"""Embedded Dify AI Application Studio (Sprint 20).

Dify is already reachable from the platform two ways that predate this
module: `app/services/integrations.py`'s `dify_client` (a single
env-configured app called from Workflow Studio's "dify" node) and the `dify`
entry in `connector_service.py`'s catalogue. Neither persists anything —
Sprint 20 sits alongside both (same precedent as `marketplace_hub.py`
alongside the Sprint 1/7 marketplace) and adds the piece neither had: a real,
governed registry of Dify application *connections*, each with its own base
URL and API key, because Dify's public Service API has no "list all apps"
call — every app and every dataset carries its own key.

`DifyApplication.api_key` / `DifyKnowledgeBase.api_key` are Dify Service/
Knowledge API keys created in Dify itself (Dify Cloud or a self-hosted
instance). They are stored so the platform can call the real API on the
user's behalf and are never serialised back to the frontend — same
never-return-the-secret rule as `Connector.credentials` in
`app/models/integration.py`.
"""

from __future__ import annotations

from datetime import UTC, datetime

from sqlalchemy import Boolean, DateTime, Float, ForeignKey, Integer, JSON, String, Text
from sqlalchemy.orm import Mapped, mapped_column

from app.db.session import Base


def _utcnow() -> datetime:
    return datetime.now(UTC)


class DifyApplication(Base):
    """A registered connection to a real Dify application. 'Publish'/'Disable'
    here govern access *inside AgenticOS* — distinct from Dify's own draft/
    published state, which the platform does not control (the public Service
    API has no publish endpoint)."""

    __tablename__ = "dify_applications"

    id: Mapped[int] = mapped_column(primary_key=True)
    app_id: Mapped[str] = mapped_column(String(40), unique=True, index=True)

    name: Mapped[str] = mapped_column(String(200), nullable=False)
    description: Mapped[str] = mapped_column(Text, default="")
    # chat | completion | workflow | agent | advanced-chat
    mode: Mapped[str] = mapped_column(String(20), default="chat", index=True)
    # draft | published | disabled | archived
    status: Mapped[str] = mapped_column(String(16), default="draft", index=True)
    # private | team | enterprise
    visibility: Mapped[str] = mapped_column(String(16), default="private")

    owner: Mapped[str] = mapped_column(String(160), default="system")
    workspace: Mapped[str] = mapped_column(String(80), default="default")
    icon: Mapped[str] = mapped_column(String(8), default="")
    icon_background: Mapped[str] = mapped_column(String(20), default="")

    base_url: Mapped[str] = mapped_column(String(500), nullable=False)
    api_key: Mapped[str] = mapped_column(String(500), nullable=False)
    # Optional separate Knowledge API key, if this app also owns a dataset.
    dataset_api_key: Mapped[str] = mapped_column(String(500), default="")

    model_provider: Mapped[str] = mapped_column(String(80), default="")
    model_name: Mapped[str] = mapped_column(String(120), default="")
    tags: Mapped[list] = mapped_column(JSON, default=list)

    # not-reviewed | in-review | approved | rejected | restricted
    governance_status: Mapped[str] = mapped_column(String(16), default="not-reviewed", index=True)

    last_published_at: Mapped[datetime | None] = mapped_column(DateTime, nullable=True)
    last_invoked_at: Mapped[datetime | None] = mapped_column(DateTime, nullable=True)

    # Rolling counters, updated transactionally on every real invocation
    # (see `dify_app_service.record_execution`) so the dashboard reads in
    # O(1) rather than aggregating the execution table on every load.
    total_executions: Mapped[int] = mapped_column(Integer, default=0)
    successful_executions: Mapped[int] = mapped_column(Integer, default=0)
    failed_executions: Mapped[int] = mapped_column(Integer, default=0)
    total_tokens: Mapped[int] = mapped_column(Integer, default=0)
    total_latency_ms: Mapped[int] = mapped_column(Integer, default=0)
    estimated_cost: Mapped[float] = mapped_column(Float, default=0.0)

    created_by: Mapped[str] = mapped_column(String(160), default="system")
    created_at: Mapped[datetime] = mapped_column(DateTime, default=_utcnow, index=True)
    updated_at: Mapped[datetime] = mapped_column(DateTime, default=_utcnow, onupdate=_utcnow)


class DifyExecution(Base):
    """One real invocation of a `DifyApplication`, recorded from the actual
    Dify API response — status, tokens, latency and error come from Dify,
    not from a simulated clock."""

    __tablename__ = "dify_executions"

    id: Mapped[int] = mapped_column(primary_key=True)
    execution_id: Mapped[str] = mapped_column(String(40), unique=True, index=True)

    app_id: Mapped[str] = mapped_column(
        String(40), ForeignKey("dify_applications.app_id", ondelete="CASCADE"), index=True
    )
    workflow_id: Mapped[str] = mapped_column(String(80), default="")

    # queued | running | succeeded | failed | cancelled
    status: Mapped[str] = mapped_column(String(16), default="queued", index=True)

    started_at: Mapped[datetime] = mapped_column(DateTime, default=_utcnow, index=True)
    completed_at: Mapped[datetime | None] = mapped_column(DateTime, nullable=True)
    duration_ms: Mapped[int] = mapped_column(Integer, default=0)

    input_tokens: Mapped[int] = mapped_column(Integer, default=0)
    output_tokens: Mapped[int] = mapped_column(Integer, default=0)
    total_tokens: Mapped[int] = mapped_column(Integer, default=0)
    estimated_cost: Mapped[float] = mapped_column(Float, default=0.0)

    error_message: Mapped[str] = mapped_column(Text, default="")
    # user | api | workflow | n8n | agent | scheduled
    triggered_by: Mapped[str] = mapped_column(String(16), default="user")
    actor: Mapped[str] = mapped_column(String(160), default="system")

    trace_id: Mapped[str] = mapped_column(String(64), default="")
    model: Mapped[str] = mapped_column(String(120), default="")
    conversation_id: Mapped[str] = mapped_column(String(120), default="")
    dify_task_id: Mapped[str] = mapped_column(String(120), default="")

    inputs: Mapped[dict] = mapped_column(JSON, default=dict)
    query: Mapped[str] = mapped_column(Text, default="")
    output: Mapped[str] = mapped_column(Text, default="")
    # Per-node trace, only populated for workflow-mode apps whose response
    # includes `workflow_run_id`/node events — [] otherwise, never fabricated.
    steps: Mapped[list] = mapped_column(JSON, default=list)


class DifyKnowledgeBase(Base):
    """A real Dify dataset (Knowledge API), created via `POST /datasets` and
    tracked here so it can be governed and attached to applications."""

    __tablename__ = "dify_knowledge_bases"

    id: Mapped[int] = mapped_column(primary_key=True)
    knowledge_id: Mapped[str] = mapped_column(String(40), unique=True, index=True)
    dify_dataset_id: Mapped[str] = mapped_column(String(80), default="")

    name: Mapped[str] = mapped_column(String(200), nullable=False)
    description: Mapped[str] = mapped_column(Text, default="")
    workspace: Mapped[str] = mapped_column(String(80), default="default")

    document_count: Mapped[int] = mapped_column(Integer, default=0)
    chunk_count: Mapped[int] = mapped_column(Integer, default=0)

    # pending | indexing | ready | failed
    status: Mapped[str] = mapped_column(String(16), default="pending", index=True)
    embedding_model: Mapped[str] = mapped_column(String(120), default="")
    # vector | keyword | hybrid — mapped to Dify's indexing_technique/search_method
    retrieval_mode: Mapped[str] = mapped_column(String(16), default="hybrid")

    visibility: Mapped[str] = mapped_column(String(16), default="private")
    governance_status: Mapped[str] = mapped_column(String(16), default="not-reviewed")

    base_url: Mapped[str] = mapped_column(String(500), nullable=False)
    api_key: Mapped[str] = mapped_column(String(500), nullable=False)

    created_by: Mapped[str] = mapped_column(String(160), default="system")
    created_at: Mapped[datetime] = mapped_column(DateTime, default=_utcnow, index=True)
    updated_at: Mapped[datetime] = mapped_column(DateTime, default=_utcnow, onupdate=_utcnow)


class DifyKnowledgeDocument(Base):
    __tablename__ = "dify_knowledge_documents"

    id: Mapped[int] = mapped_column(primary_key=True)
    document_id: Mapped[str] = mapped_column(String(40), unique=True, index=True)

    knowledge_id: Mapped[str] = mapped_column(
        String(40), ForeignKey("dify_knowledge_bases.knowledge_id", ondelete="CASCADE"), index=True
    )
    dify_document_id: Mapped[str] = mapped_column(String(80), default="")

    name: Mapped[str] = mapped_column(String(300), nullable=False)
    mime_type: Mapped[str] = mapped_column(String(120), default="")
    size_bytes: Mapped[int] = mapped_column(Integer, default=0)

    # pending | indexing | ready | failed
    status: Mapped[str] = mapped_column(String(16), default="pending", index=True)
    chunk_count: Mapped[int] = mapped_column(Integer, default=0)
    indexed_at: Mapped[datetime | None] = mapped_column(DateTime, nullable=True)

    created_at: Mapped[datetime] = mapped_column(DateTime, default=_utcnow, index=True)


class DifyGovernanceConfig(Base):
    """One-to-one governance policy for a `DifyApplication`."""

    __tablename__ = "dify_governance_configs"

    id: Mapped[int] = mapped_column(primary_key=True)
    config_id: Mapped[str] = mapped_column(String(40), unique=True, index=True)
    app_id: Mapped[str] = mapped_column(
        String(40), ForeignKey("dify_applications.app_id", ondelete="CASCADE"), unique=True, index=True
    )

    enabled: Mapped[bool] = mapped_column(Boolean, default=True)
    # development | staging | production
    environment: Mapped[str] = mapped_column(String(16), default="development")
    # allow | approval | blocked
    execution_policy: Mapped[str] = mapped_column(String(16), default="allow")
    require_approval_for_production: Mapped[bool] = mapped_column(Boolean, default=True)

    max_concurrent_executions: Mapped[int] = mapped_column(Integer, default=10)
    max_execution_duration: Mapped[int] = mapped_column(Integer, default=300)
    daily_execution_limit: Mapped[int] = mapped_column(Integer, default=10000)
    monthly_token_limit: Mapped[int] = mapped_column(Integer, default=10_000_000)

    allowed_models: Mapped[list] = mapped_column(JSON, default=list)
    allow_external_knowledge: Mapped[bool] = mapped_column(Boolean, default=True)
    allow_tools: Mapped[bool] = mapped_column(Boolean, default=True)
    allow_file_upload: Mapped[bool] = mapped_column(Boolean, default=True)
    allow_web_access: Mapped[bool] = mapped_column(Boolean, default=False)

    pii_protection: Mapped[bool] = mapped_column(Boolean, default=True)
    audit_logging: Mapped[bool] = mapped_column(Boolean, default=True)
    retention_days: Mapped[int] = mapped_column(Integer, default=90)

    created_at: Mapped[datetime] = mapped_column(DateTime, default=_utcnow)
    updated_at: Mapped[datetime] = mapped_column(DateTime, default=_utcnow, onupdate=_utcnow)


class DifyAuditEvent(Base):
    """A real governance action, not sample data — written by
    `dify_governance_service` every time a policy, key or connection actually
    changes (see `record_audit` for the platform-wide audit trail this
    mirrors at module scope)."""

    __tablename__ = "dify_audit_events"

    id: Mapped[int] = mapped_column(primary_key=True)
    event_id: Mapped[str] = mapped_column(String(40), unique=True, index=True)

    # Null for a workspace-level event (e.g. connector default registered).
    app_id: Mapped[str | None] = mapped_column(String(40), nullable=True, index=True)
    action: Mapped[str] = mapped_column(String(120), nullable=False)
    actor: Mapped[str] = mapped_column(String(160), default="system")
    # info | warning | critical
    severity: Mapped[str] = mapped_column(String(12), default="info")
    description: Mapped[str] = mapped_column(Text, default="")

    created_at: Mapped[datetime] = mapped_column(DateTime, default=_utcnow, index=True)
