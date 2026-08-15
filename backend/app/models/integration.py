"""Integration Hub models (Sprint 7): connectors, webhooks, OAuth and sync.

Sprint 7 makes the platform extensible. Three of its six domains already had a
home and are *extended* here rather than duplicated:

* **MCP servers** stay in `app.models.platform.MCPServer`. Sprint 7 adds the
  lifecycle and capability columns that model was missing (version, resource and
  prompt counts, the Running/Stopped state machine) directly to it, so the tools
  it has already mirrored into the catalogue keep working.
* **Marketplace assets** stay in `app.models.platform.MarketplaceListing`.
  `AssetInstallation` and `AssetRating` below record *who* installed or rated
  what, which the single `installed` boolean on the listing could not.
* **API keys, audit and settings** are Sprint 6's and are reused as-is.

Everything else is new: `Connector`, `SyncJob`, `Webhook`, `WebhookDelivery`,
`OAuthConnection`, `OAuthFlow`, `APIEndpoint` and `IntegrationHealth`.

Two shapes are load-bearing:

* **Credentials live in `Connector.credentials` and never leave the process.**
  The read path returns `authenticated` — whether the required fields are
  present — and never the values. Same rule as `MCPServer.auth_token`.
* **Health is a stored row, not a computed guess.** `IntegrationHealth` keeps a
  running tally of probes (`checks_total` / `checks_ok`) so availability is
  measured over time instead of being re-invented from the last single probe.
"""

from datetime import UTC, datetime

from sqlalchemy import (
    Boolean,
    DateTime,
    Float,
    ForeignKey,
    Integer,
    JSON,
    String,
    Text,
)
from sqlalchemy.orm import Mapped, mapped_column

from app.db.session import Base


def _utcnow() -> datetime:
    return datetime.now(UTC)


class Connector(Base):
    """An installed enterprise connector.

    A row exists only once a connector has been installed; the catalogue of
    what *can* be installed is a descriptor table in `connector_service`, not a
    database table, because it ships with the code and has no per-install state.
    """

    __tablename__ = "connectors"

    id: Mapped[int] = mapped_column(primary_key=True)
    connector_id: Mapped[str] = mapped_column(String(40), unique=True, index=True)

    # Catalogue key ('github', 'salesforce'). Ties the row back to its descriptor.
    slug: Mapped[str] = mapped_column(String(60), index=True)
    name: Mapped[str] = mapped_column(String(120), nullable=False)
    description: Mapped[str] = mapped_column(Text, default="")

    # AI | Cloud | CRM | ERP | Database | Storage | Messaging |
    # Source Control | ITSM | Productivity | Security | Custom
    category: Mapped[str] = mapped_column(String(40), default="Custom", index=True)
    vendor: Mapped[str] = mapped_column(String(120), default="")
    version: Mapped[str] = mapped_column(String(20), default="1.0.0")
    icon: Mapped[str] = mapped_column(String(40), default="extension")
    docs_url: Mapped[str] = mapped_column(String(400), default="")

    # Installed | Disconnected | Syncing | Error | Disabled
    status: Mapped[str] = mapped_column(String(20), default="Disconnected", index=True)
    last_error: Mapped[str | None] = mapped_column(Text, nullable=True)

    supports_webhook: Mapped[bool] = mapped_column(Boolean, default=False)
    supports_oauth: Mapped[bool] = mapped_column(Boolean, default=False)

    # Non-secret configuration (base URL, workspace, project key…).
    config: Mapped[dict] = mapped_column(JSON, default=dict)
    # Secrets. Never serialised — the API reports `authenticated` instead.
    credentials: Mapped[dict] = mapped_column(JSON, default=dict)

    # Set when the connector authenticates through an OAuth connection rather
    # than its own stored credentials.
    oauth_connection_id: Mapped[str | None] = mapped_column(String(40), nullable=True)

    last_sync_at: Mapped[datetime | None] = mapped_column(DateTime, nullable=True)
    last_sync_records: Mapped[int] = mapped_column(Integer, default=0)
    # Minutes between scheduled syncs. 0 disables scheduling entirely.
    sync_interval_minutes: Mapped[int] = mapped_column(Integer, default=0)

    installed_by: Mapped[str] = mapped_column(String(160), default="system")
    created_at: Mapped[datetime] = mapped_column(DateTime, default=_utcnow)
    updated_at: Mapped[datetime] = mapped_column(DateTime, default=_utcnow, onupdate=_utcnow)


class SyncJob(Base):
    """One synchronisation run against a connector."""

    __tablename__ = "sync_jobs"

    id: Mapped[int] = mapped_column(primary_key=True)
    job_id: Mapped[str] = mapped_column(String(40), unique=True, index=True)

    connector_id: Mapped[str] = mapped_column(String(40), index=True)
    # Idle | Running | Completed | Failed
    status: Mapped[str] = mapped_column(String(20), default="Running", index=True)

    started_at: Mapped[datetime] = mapped_column(DateTime, default=_utcnow, index=True)
    completed_at: Mapped[datetime | None] = mapped_column(DateTime, nullable=True)
    duration_ms: Mapped[int] = mapped_column(Integer, default=0)

    records_processed: Mapped[int] = mapped_column(Integer, default=0)
    error_message: Mapped[str | None] = mapped_column(Text, nullable=True)
    # What the driver actually did, step by step — the evidence behind the count.
    detail: Mapped[list] = mapped_column(JSON, default=list)
    triggered_by: Mapped[str] = mapped_column(String(160), default="system")


class Webhook(Base):
    """An inbound or outbound webhook.

    Outgoing webhooks POST a signed payload to `endpoint`. Incoming webhooks are
    *served* at `/api/v1/integrations/webhooks/incoming/{slug}`; `endpoint` then
    holds that public URL so the UI can show operators what to paste upstream.
    """

    __tablename__ = "webhooks"

    id: Mapped[int] = mapped_column(primary_key=True)
    webhook_id: Mapped[str] = mapped_column(String(40), unique=True, index=True)

    name: Mapped[str] = mapped_column(String(160), nullable=False)
    description: Mapped[str] = mapped_column(Text, default="")
    # Incoming | Outgoing
    direction: Mapped[str] = mapped_column(String(12), default="Outgoing", index=True)

    endpoint: Mapped[str] = mapped_column(String(500), default="")
    # Path segment for an incoming hook. Unguessable, so the URL is itself a
    # weak capability on top of the HMAC signature check.
    slug: Mapped[str] = mapped_column(String(60), default="", index=True)

    active: Mapped[bool] = mapped_column(Boolean, default=True, index=True)
    # HMAC-SHA256 shared secret. Signs outgoing bodies, verifies incoming ones.
    secret: Mapped[str] = mapped_column(String(200), default="")

    # Platform events this hook subscribes to ('workflow.completed', …).
    # Empty means every event.
    events: Mapped[list] = mapped_column(JSON, default=list)
    headers: Mapped[dict] = mapped_column(JSON, default=dict)

    retry_count: Mapped[int] = mapped_column(Integer, default=3)
    # Seconds before the first retry; doubles on each subsequent attempt.
    retry_backoff_seconds: Mapped[int] = mapped_column(Integer, default=2)
    timeout_seconds: Mapped[int] = mapped_column(Integer, default=15)

    connector_id: Mapped[str | None] = mapped_column(String(40), nullable=True)

    last_triggered_at: Mapped[datetime | None] = mapped_column(DateTime, nullable=True)
    success_count: Mapped[int] = mapped_column(Integer, default=0)
    failure_count: Mapped[int] = mapped_column(Integer, default=0)

    created_by: Mapped[str] = mapped_column(String(160), default="system")
    created_at: Mapped[datetime] = mapped_column(DateTime, default=_utcnow)
    updated_at: Mapped[datetime] = mapped_column(DateTime, default=_utcnow, onupdate=_utcnow)


class WebhookDelivery(Base):
    """One delivery attempt sequence for a webhook — the audit of what was sent."""

    __tablename__ = "webhook_deliveries"

    id: Mapped[int] = mapped_column(primary_key=True)
    delivery_id: Mapped[str] = mapped_column(String(40), unique=True, index=True)

    webhook_id: Mapped[str] = mapped_column(String(40), index=True)
    event: Mapped[str] = mapped_column(String(120), default="test")
    direction: Mapped[str] = mapped_column(String(12), default="Outgoing")

    # Succeeded | Failed | Rejected
    status: Mapped[str] = mapped_column(String(20), default="Failed", index=True)
    status_code: Mapped[int | None] = mapped_column(Integer, nullable=True)
    attempts: Mapped[int] = mapped_column(Integer, default=1)
    duration_ms: Mapped[int] = mapped_column(Integer, default=0)

    request_body: Mapped[str] = mapped_column(Text, default="")
    response_body: Mapped[str] = mapped_column(Text, default="")
    error: Mapped[str | None] = mapped_column(Text, nullable=True)

    created_at: Mapped[datetime] = mapped_column(DateTime, default=_utcnow, index=True)


class OAuthConnection(Base):
    """A completed OAuth 2.0 authorisation against a third-party provider.

    Tokens are stored so the platform can act on the user's behalf; like every
    other secret in this schema they are never serialised outward. The read path
    returns the granted scopes and the expiry, which is what an operator needs.
    """

    __tablename__ = "oauth_connections"

    id: Mapped[int] = mapped_column(primary_key=True)
    connection_id: Mapped[str] = mapped_column(String(40), unique=True, index=True)

    # Registry key ('google', 'github'…) from `oauth_service.PROVIDERS`.
    provider_id: Mapped[str] = mapped_column(String(40), index=True)
    account_name: Mapped[str] = mapped_column(String(200), default="")
    account_id: Mapped[str] = mapped_column(String(200), default="")

    scopes: Mapped[list] = mapped_column(JSON, default=list)
    connected: Mapped[bool] = mapped_column(Boolean, default=False, index=True)

    access_token: Mapped[str] = mapped_column(Text, default="")
    refresh_token: Mapped[str] = mapped_column(Text, default="")
    token_type: Mapped[str] = mapped_column(String(40), default="Bearer")

    expires_at: Mapped[datetime | None] = mapped_column(DateTime, nullable=True)
    connected_at: Mapped[datetime] = mapped_column(DateTime, default=_utcnow)
    last_refreshed_at: Mapped[datetime | None] = mapped_column(DateTime, nullable=True)
    disconnected_at: Mapped[datetime | None] = mapped_column(DateTime, nullable=True)
    last_error: Mapped[str | None] = mapped_column(Text, nullable=True)

    owner_id: Mapped[int | None] = mapped_column(ForeignKey("users.id"), nullable=True)
    created_by: Mapped[str] = mapped_column(String(160), default="system")


class OAuthFlow(Base):
    """An authorisation in flight: the `state` and PKCE verifier awaiting callback.

    Separate from `OAuthConnection` on purpose — a row here is not a connection,
    it is a one-shot nonce. Consumed rows are deleted, and stale ones expire, so
    a replayed callback cannot mint a second connection.
    """

    __tablename__ = "oauth_flows"

    id: Mapped[int] = mapped_column(primary_key=True)
    state: Mapped[str] = mapped_column(String(80), unique=True, index=True)

    provider_id: Mapped[str] = mapped_column(String(40), index=True)
    code_verifier: Mapped[str] = mapped_column(String(200), default="")
    redirect_uri: Mapped[str] = mapped_column(String(500), default="")
    scopes: Mapped[list] = mapped_column(JSON, default=list)

    created_by: Mapped[str] = mapped_column(String(160), default="system")
    owner_id: Mapped[int | None] = mapped_column(ForeignKey("users.id"), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime, default=_utcnow, index=True)
    expires_at: Mapped[datetime] = mapped_column(DateTime, default=_utcnow)


class APIEndpoint(Base):
    """An external HTTP endpoint the platform can call through the API gateway."""

    __tablename__ = "api_endpoints"

    id: Mapped[int] = mapped_column(primary_key=True)
    endpoint_id: Mapped[str] = mapped_column(String(40), unique=True, index=True)

    name: Mapped[str] = mapped_column(String(160), nullable=False)
    description: Mapped[str] = mapped_column(Text, default="")
    method: Mapped[str] = mapped_column(String(10), default="GET")
    url: Mapped[str] = mapped_column(String(500), default="")

    # none | bearer | basic | header
    auth_type: Mapped[str] = mapped_column(String(20), default="none")
    credentials: Mapped[dict] = mapped_column(JSON, default=dict)
    headers: Mapped[dict] = mapped_column(JSON, default=dict)

    timeout_seconds: Mapped[int] = mapped_column(Integer, default=30)
    connector_id: Mapped[str | None] = mapped_column(String(40), nullable=True)

    last_called_at: Mapped[datetime | None] = mapped_column(DateTime, nullable=True)
    call_count: Mapped[int] = mapped_column(Integer, default=0)
    created_at: Mapped[datetime] = mapped_column(DateTime, default=_utcnow)


class IntegrationHealth(Base):
    """Rolling health for one integration, updated by every probe.

    `availability_percent` is `checks_ok / checks_total`, so it is a measurement
    over the row's whole life rather than a restatement of the last probe.
    """

    __tablename__ = "integration_health"

    id: Mapped[int] = mapped_column(primary_key=True)
    # 'connector:<id>', 'mcp:<id>', 'webhook:<id>', 'oauth:<id>'
    integration_id: Mapped[str] = mapped_column(String(80), unique=True, index=True)

    kind: Mapped[str] = mapped_column(String(20), default="connector", index=True)
    label: Mapped[str] = mapped_column(String(160), default="")

    # Healthy | Warning | Critical
    status: Mapped[str] = mapped_column(String(16), default="Healthy", index=True)
    latency_ms: Mapped[int] = mapped_column(Integer, default=0)
    availability_percent: Mapped[float] = mapped_column(Float, default=100.0)

    checks_total: Mapped[int] = mapped_column(Integer, default=0)
    checks_ok: Mapped[int] = mapped_column(Integer, default=0)
    consecutive_failures: Mapped[int] = mapped_column(Integer, default=0)

    detail: Mapped[str] = mapped_column(Text, default="")
    last_checked_at: Mapped[datetime] = mapped_column(DateTime, default=_utcnow)


class AssetInstallation(Base):
    """A marketplace asset installed into this platform.

    The listing's `installed` flag says *whether*; this says which version, when
    and by whom — which is what makes upgrade and rollback possible.
    """

    __tablename__ = "asset_installations"

    id: Mapped[int] = mapped_column(primary_key=True)
    installation_id: Mapped[str] = mapped_column(String(40), unique=True, index=True)

    asset_id: Mapped[str] = mapped_column(String(40), index=True)
    version: Mapped[str] = mapped_column(String(20), default="1.0.0")
    # What the install materialised ('agent', 'workflow', 'tool', 'crew') and
    # the name it created, so uninstall can find it again.
    created_kind: Mapped[str] = mapped_column(String(20), default="")
    created_name: Mapped[str] = mapped_column(String(200), default="")

    installed_by: Mapped[str] = mapped_column(String(160), default="system")
    installed_at: Mapped[datetime] = mapped_column(DateTime, default=_utcnow)
    updated_at: Mapped[datetime | None] = mapped_column(DateTime, nullable=True)


class AssetRating(Base):
    """One rater's score for a listing.

    Stored per actor so re-rating replaces the previous score instead of
    inflating the average, which a bare counter on the listing could not do.
    """

    __tablename__ = "asset_ratings"

    id: Mapped[int] = mapped_column(primary_key=True)
    asset_id: Mapped[str] = mapped_column(String(40), index=True)
    actor: Mapped[str] = mapped_column(String(160), default="system", index=True)
    score: Mapped[float] = mapped_column(Float, default=0.0)
    comment: Mapped[str] = mapped_column(Text, default="")
    created_at: Mapped[datetime] = mapped_column(DateTime, default=_utcnow)
    updated_at: Mapped[datetime] = mapped_column(DateTime, default=_utcnow, onupdate=_utcnow)
