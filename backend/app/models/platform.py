"""Marketplace, API keys and audit log."""

from datetime import UTC, datetime

from sqlalchemy import Boolean, DateTime, Float, ForeignKey, Integer, JSON, String, Text
from sqlalchemy.orm import Mapped, mapped_column

from app.db.session import Base



def _utcnow() -> datetime:
    return datetime.now(UTC)


class MCPServer(Base):
    """A Model Context Protocol server the platform can borrow tools from.

    Tools discovered on a server are mirrored into the normal `tools` catalogue
    so agents invoke them exactly like any built-in tool — the MCP hop is an
    implementation detail of the transport, not a second tool system.
    """

    __tablename__ = "mcp_servers"

    id: Mapped[int] = mapped_column(primary_key=True)
    server_id: Mapped[str] = mapped_column(String(40), unique=True, index=True)

    name: Mapped[str] = mapped_column(String(120), nullable=False)
    description: Mapped[str] = mapped_column(Text, default="")

    # 'http' speaks JSON-RPC over HTTP. 'stdio' launches a local process; it is
    # modelled here but only reachable where the platform can spawn processes.
    transport: Mapped[str] = mapped_column(String(20), default="http")
    url: Mapped[str] = mapped_column(String(500), default="")
    command: Mapped[str] = mapped_column(String(500), default="")

    # Sent as a bearer token when present. Stored as-is; treat the row as a
    # secret and keep database access restricted.
    auth_token: Mapped[str] = mapped_column(String(500), default="")

    # Connected | Disconnected | Error
    status: Mapped[str] = mapped_column(String(20), default="Disconnected", index=True)
    last_error: Mapped[str | None] = mapped_column(Text, nullable=True)

    enabled: Mapped[bool] = mapped_column(Boolean, default=True)
    tool_count: Mapped[int] = mapped_column(Integer, default=0)
    # Tool descriptors from the last successful discovery.
    discovered_tools: Mapped[list] = mapped_column(JSON, default=list)

    created_by: Mapped[str] = mapped_column(String(160), default="system")
    created_at: Mapped[datetime] = mapped_column(DateTime, default=_utcnow)
    last_seen_at: Mapped[datetime | None] = mapped_column(DateTime, nullable=True)

    # --- Sprint 7 (Integration Hub) -------------------------------------
    # `status` above is the *connection* verdict the existing console shows and
    # is left exactly as it was. The Integration Hub manages a *lifecycle* —
    # Running/Stopped/Starting/Stopping/Error — which is a different question:
    # a server can be Running and momentarily unreachable. Two columns rather
    # than one overloaded string, so neither view has to guess.
    lifecycle: Mapped[str] = mapped_column(String(20), default="Stopped", index=True)
    version: Mapped[str] = mapped_column(String(20), default="1.0.0")

    # Advertised by the server's `initialize` response: tools, resources,
    # prompts, logging, …
    capabilities: Mapped[list] = mapped_column(JSON, default=list)
    resource_count: Mapped[int] = mapped_column(Integer, default=0)
    prompt_count: Mapped[int] = mapped_column(Integer, default=0)
    discovered_resources: Mapped[list] = mapped_column(JSON, default=list)
    discovered_prompts: Mapped[list] = mapped_column(JSON, default=list)

    updated_at: Mapped[datetime] = mapped_column(DateTime, default=_utcnow, onupdate=_utcnow)


class MarketplaceListing(Base):
    __tablename__ = "marketplace_listings"

    id: Mapped[int] = mapped_column(primary_key=True)
    listing_id: Mapped[str] = mapped_column(String(40), unique=True, index=True)

    # agent | tool | workflow | crew
    kind: Mapped[str] = mapped_column(String(20), default="agent", index=True)
    name: Mapped[str] = mapped_column(String(160), nullable=False)
    summary: Mapped[str] = mapped_column(String(400), default="")
    description: Mapped[str] = mapped_column(Text, default="")

    publisher: Mapped[str] = mapped_column(String(160), default="PrimeAgentic")
    version: Mapped[str] = mapped_column(String(20), default="1.0.0")
    category: Mapped[str] = mapped_column(String(60), default="General")
    tags: Mapped[list] = mapped_column(JSON, default=list)
    icon: Mapped[str] = mapped_column(String(40), default="build")

    rating: Mapped[float] = mapped_column(Float, default=4.5)
    ratings_count: Mapped[int] = mapped_column(Integer, default=0)
    downloads: Mapped[int] = mapped_column(Integer, default=0)
    verified: Mapped[bool] = mapped_column(Boolean, default=False)

    # Everything needed to materialise the asset on install.
    payload: Mapped[dict] = mapped_column(JSON, default=dict)
    installed: Mapped[bool] = mapped_column(Boolean, default=False)
    created_at: Mapped[datetime] = mapped_column(DateTime, default=_utcnow)


class ApiKey(Base):
    __tablename__ = "api_keys"

    id: Mapped[int] = mapped_column(primary_key=True)
    key_id: Mapped[str] = mapped_column(String(40), unique=True, index=True)
    name: Mapped[str] = mapped_column(String(140), nullable=False)

    # Only the hash is stored. The plaintext is shown once, at creation.
    key_hash: Mapped[str] = mapped_column(String(255), nullable=False)
    prefix: Mapped[str] = mapped_column(String(16), default="")
    scopes: Mapped[list] = mapped_column(JSON, default=list)

    owner_id: Mapped[int | None] = mapped_column(ForeignKey("users.id"), nullable=True)
    revoked: Mapped[bool] = mapped_column(Boolean, default=False)
    last_used_at: Mapped[datetime | None] = mapped_column(DateTime, nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime, default=_utcnow)

    # NULL means the key never expires. Verification refuses an elapsed key, so
    # this is an enforcement boundary and not just a display field.
    expires_at: Mapped[datetime | None] = mapped_column(DateTime, nullable=True)
    # Rotation replaces the secret in place, keeping the key's identity, scopes
    # and audit history — so callers update one value instead of re-onboarding.
    rotated_at: Mapped[datetime | None] = mapped_column(DateTime, nullable=True)
    usage_count: Mapped[int] = mapped_column(Integer, default=0)
    created_by: Mapped[str] = mapped_column(String(160), default="system")


class AuditLog(Base):
    __tablename__ = "audit_logs"

    id: Mapped[int] = mapped_column(primary_key=True)
    event_id: Mapped[str] = mapped_column(String(40), unique=True, index=True)

    actor: Mapped[str] = mapped_column(String(160), default="system")
    action: Mapped[str] = mapped_column(String(80), index=True)
    target: Mapped[str] = mapped_column(String(200), default="")
    outcome: Mapped[str] = mapped_column(String(20), default="success")
    detail: Mapped[str] = mapped_column(Text, default="")
    meta: Mapped[dict] = mapped_column(JSON, default=dict)
    created_at: Mapped[datetime] = mapped_column(DateTime, default=_utcnow, index=True)

    # Sprint 6 splits the old free-text `target` into a typed resource and its
    # identifier so the audit view can filter by resource kind. `target` is kept
    # and still written: existing rows only have that, and the read path falls
    # back to it rather than showing a blank column for everything historical.
    resource: Mapped[str] = mapped_column(String(60), default="", index=True)
    resource_id: Mapped[str] = mapped_column(String(120), default="")
    ip_address: Mapped[str | None] = mapped_column(String(64), nullable=True)
