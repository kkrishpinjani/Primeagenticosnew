"""Embedded n8n Workflow Automation Studio (Sprint 21).

n8n already has a real, single-instance integration that predates this
module: `app/services/integrations.py`'s `n8n_client` (webhook `trigger()` +
`status()`, used by the Workflow Studio "n8n" node) and the `n8n` entry in
`connector_service.py`'s catalogue. Neither persists anything, and neither is
touched here — this module sits alongside them, the same precedent
`app/models/dify.py` set for Dify in Sprint 20.

Unlike Dify's public Service API, n8n's REST API (`/api/v1/*`) genuinely
supports listing/creating/updating/deleting/activating workflows and
listing/getting executions — so workflows and executions are *not* mirrored
into local tables the way `DifyApplication`/`DifyExecution` are. They are
read live from the real instance and translated into AgenticOS's domain
shape (see `n8n_workflow_service.py` / `n8n_execution_service.py`). Only what
n8n's API cannot express is stored here:

- `N8nConnection` — the one registered instance (base URL + management API
  key), since there is exactly one n8n instance per environment, not a
  per-application registry like Dify's.
- `N8nExecutionRecord` — a lightweight AgenticOS-side ledger, written only
  when *we* initiate an execution, carrying attribution n8n's own execution
  record has no field for (source agent/Dify/user, approval state).
- `N8nGovernanceConfig` — a single governed policy for the instance.
- `N8nAuditEvent` — real governance actions, not sample data, same
  precedent as `DifyAuditEvent`.
"""

from __future__ import annotations

from datetime import UTC, datetime

from sqlalchemy import Boolean, DateTime, Integer, JSON, String, Text
from sqlalchemy.orm import Mapped, mapped_column

from app.db.session import Base


def _utcnow() -> datetime:
    return datetime.now(UTC)


class N8nConnection(Base):
    """The registered connection to a real n8n instance. There is exactly one
    live row in ordinary operation — `n8n_workflow_service.get_connection`
    lazily creates a disconnected default the first time one is asked for."""

    __tablename__ = "n8n_connections"

    id: Mapped[int] = mapped_column(primary_key=True)
    connection_id: Mapped[str] = mapped_column(String(40), unique=True, index=True)

    name: Mapped[str] = mapped_column(String(200), default="n8n")
    display_name: Mapped[str] = mapped_column(String(200), default="n8n")
    base_url: Mapped[str] = mapped_column(String(500), default="")
    api_key: Mapped[str] = mapped_column(String(500), default="")
    version: Mapped[str] = mapped_column(String(40), default="")

    # connected | disconnected | degraded
    status: Mapped[str] = mapped_column(String(16), default="disconnected", index=True)
    # development | staging | production
    environment: Mapped[str] = mapped_column(String(16), default="development")
    enabled: Mapped[bool] = mapped_column(Boolean, default=True)
    white_labelled: Mapped[bool] = mapped_column(Boolean, default=True)

    last_health_check_at: Mapped[datetime | None] = mapped_column(DateTime, nullable=True)

    created_at: Mapped[datetime] = mapped_column(DateTime, default=_utcnow)
    updated_at: Mapped[datetime] = mapped_column(DateTime, default=_utcnow, onupdate=_utcnow)


class N8nExecutionRecord(Base):
    """AgenticOS-side ledger entry, written only for executions *we* start —
    n8n's own execution history (read live) is the source of truth for
    status/duration/node results; this only adds the attribution n8n's API
    has no field for."""

    __tablename__ = "n8n_execution_records"

    id: Mapped[int] = mapped_column(primary_key=True)
    record_id: Mapped[str] = mapped_column(String(40), unique=True, index=True)

    n8n_execution_id: Mapped[str] = mapped_column(String(80), default="", index=True)
    workflow_id: Mapped[str] = mapped_column(String(80), default="", index=True)
    workflow_name: Mapped[str] = mapped_column(String(300), default="")

    # agent | dify | n8n | user | system
    source: Mapped[str] = mapped_column(String(16), default="user")
    source_id: Mapped[str] = mapped_column(String(120), default="")
    environment: Mapped[str] = mapped_column(String(16), default="development")

    requires_approval: Mapped[bool] = mapped_column(Boolean, default=False)
    approved_by: Mapped[str] = mapped_column(String(160), default="")

    accepted: Mapped[bool] = mapped_column(Boolean, default=True)
    error_message: Mapped[str] = mapped_column(Text, default="")

    actor: Mapped[str] = mapped_column(String(160), default="system")
    requested_at: Mapped[datetime] = mapped_column(DateTime, default=_utcnow, index=True)


class N8nGovernanceConfig(Base):
    """Single governed policy for the connected n8n instance — one row,
    lazily created with defaults on first read (see
    `n8n_governance_service.get_config`)."""

    __tablename__ = "n8n_governance_configs"

    id: Mapped[int] = mapped_column(primary_key=True)
    config_id: Mapped[str] = mapped_column(String(40), unique=True, index=True)

    enabled: Mapped[bool] = mapped_column(Boolean, default=True)
    # allow | approval | blocked
    execution_policy: Mapped[str] = mapped_column(String(16), default="allow")
    require_approval_for_production: Mapped[bool] = mapped_column(Boolean, default=True)

    allow_webhooks: Mapped[bool] = mapped_column(Boolean, default=True)
    allow_external_http: Mapped[bool] = mapped_column(Boolean, default=True)
    allow_code_nodes: Mapped[bool] = mapped_column(Boolean, default=False)
    allow_community_nodes: Mapped[bool] = mapped_column(Boolean, default=False)
    allow_file_operations: Mapped[bool] = mapped_column(Boolean, default=True)
    allow_credential_creation: Mapped[bool] = mapped_column(Boolean, default=False)
    allow_workflow_activation: Mapped[bool] = mapped_column(Boolean, default=True)
    allow_production_execution: Mapped[bool] = mapped_column(Boolean, default=True)

    max_concurrent_executions: Mapped[int] = mapped_column(Integer, default=10)
    max_execution_duration_seconds: Mapped[int] = mapped_column(Integer, default=300)
    daily_execution_limit: Mapped[int] = mapped_column(Integer, default=5000)
    monthly_execution_limit: Mapped[int] = mapped_column(Integer, default=100_000)

    audit_logging: Mapped[bool] = mapped_column(Boolean, default=True)
    pii_protection: Mapped[bool] = mapped_column(Boolean, default=True)
    retention_days: Mapped[int] = mapped_column(Integer, default=90)

    created_at: Mapped[datetime] = mapped_column(DateTime, default=_utcnow)
    updated_at: Mapped[datetime] = mapped_column(DateTime, default=_utcnow, onupdate=_utcnow)


class N8nAuditEvent(Base):
    """A real governance action, not sample data — written by
    `n8n_governance_service` / `n8n_workflow_service` / `n8n_execution_service`
    every time a connection, policy or workflow actually changes."""

    __tablename__ = "n8n_audit_events"

    id: Mapped[int] = mapped_column(primary_key=True)
    event_id: Mapped[str] = mapped_column(String(40), unique=True, index=True)

    action: Mapped[str] = mapped_column(String(120), nullable=False)
    actor: Mapped[str] = mapped_column(String(160), default="system")
    # workflow | execution | credential | instance | policy | webhook | project | system
    resource_type: Mapped[str] = mapped_column(String(20), default="system")
    resource_id: Mapped[str] = mapped_column(String(120), default="")
    resource_name: Mapped[str] = mapped_column(String(300), default="")
    # info | warning | critical
    severity: Mapped[str] = mapped_column(String(12), default="info")
    description: Mapped[str] = mapped_column(Text, default="")
    event_metadata: Mapped[dict] = mapped_column(JSON, default=dict)

    created_at: Mapped[datetime] = mapped_column(DateTime, default=_utcnow, index=True)
