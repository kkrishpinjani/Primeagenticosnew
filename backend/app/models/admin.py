"""Administration & Security models: RBAC, tenancy, sessions and governance.

These complete the identity layer that `app/models/user.py` deliberately left
as a stub ("a small fixed set for the MVP ... the Administration phase turns
these into a full permission matrix").

Three shapes here are load-bearing and worth stating outright:

* **Roles keep their integer primary key but are addressed by `name`.** The
  existing API already accepts `{"role": "admin"}`, and the frontend contract
  wants a string `roleId`. Reusing the unique slug for both means no second
  identifier to keep in sync, and role assignments survive a database reload
  that renumbers the surrogate keys.

* **Sessions are real rows, not a view over the JWT.** Terminating a session
  has to actually stop the token working, so the access token carries the
  session id as a `sid` claim and authentication rejects a token whose session
  is gone. A "terminate" button that only hid a row would be theatre.

* **`Tenant` groups organisations; it does not replace them.** Organisations
  already anchor `User.organization_id` and the tenant scoping in
  `app.core.tenant`. Rewriting that anchor would touch every scoped query, so a
  tenant sits one level above and organisations point up at it.

Counts exposed on a tenant (users, workflows, storage) are computed at read
time rather than stored. A denormalised counter that drifts is worse than a
join, and none of these are hot enough to need one.
"""

from datetime import UTC, datetime

from sqlalchemy import (
    Boolean,
    Column,
    DateTime,
    ForeignKey,
    Integer,
    JSON,
    String,
    Table,
    Text,
)
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.db.session import Base


def _utcnow() -> datetime:
    return datetime.now(UTC)


# Roles ↔ Permissions, many-to-many.
role_permissions = Table(
    "role_permissions",
    Base.metadata,
    Column("role_id", ForeignKey("roles.id", ondelete="CASCADE"), primary_key=True),
    Column("permission_id", ForeignKey("permissions.id", ondelete="CASCADE"), primary_key=True),
)

# Users ↔ Roles, many-to-many.
#
# `User.role_id` stays as the *primary* role because every permission check in
# the codebase reads `user.role_name` off it. This table carries the additional
# roles Sprint 6 assigns, and the service layer keeps the two consistent: the
# first assigned role is written back to `role_id`.
user_roles = Table(
    "user_roles",
    Base.metadata,
    Column("user_id", ForeignKey("users.id", ondelete="CASCADE"), primary_key=True),
    Column("role_id", ForeignKey("roles.id", ondelete="CASCADE"), primary_key=True),
)


class Permission(Base):
    """One resource/action pair an role can be granted."""

    __tablename__ = "permissions"

    id: Mapped[int] = mapped_column(primary_key=True)
    # Slug form, "resource:action" — stable across environments.
    permission_id: Mapped[str] = mapped_column(String(80), unique=True, index=True)

    resource: Mapped[str] = mapped_column(String(60), nullable=False, index=True)
    action: Mapped[str] = mapped_column(String(40), nullable=False)
    description: Mapped[str] = mapped_column(Text, default="")

    roles: Mapped[list["object"]] = relationship(
        "Role", secondary=role_permissions, back_populates="permissions"
    )


class Tenant(Base):
    """A billing/isolation boundary containing one or more organisations."""

    __tablename__ = "tenants"

    id: Mapped[int] = mapped_column(primary_key=True)
    tenant_id: Mapped[str] = mapped_column(String(40), unique=True, index=True)

    name: Mapped[str] = mapped_column(String(160), nullable=False)
    # Community | Professional | Enterprise
    plan: Mapped[str] = mapped_column(String(40), default="Enterprise")
    active: Mapped[bool] = mapped_column(Boolean, default=True)
    created_at: Mapped[datetime] = mapped_column(DateTime, default=_utcnow)


class UserSession(Base):
    """A signed-in session. The access token's `sid` claim points here.

    `active` is authoritative: `core.authentication` refuses a token whose
    session row is inactive, which is what makes remote termination real.
    """

    __tablename__ = "user_sessions"

    id: Mapped[int] = mapped_column(primary_key=True)
    session_id: Mapped[str] = mapped_column(String(40), unique=True, index=True)

    user_id: Mapped[int | None] = mapped_column(
        ForeignKey("users.id", ondelete="CASCADE"), nullable=True, index=True
    )

    ip_address: Mapped[str] = mapped_column(String(64), default="")
    # Parsed from the User-Agent at login. Empty when the client sent none.
    device: Mapped[str] = mapped_column(String(120), default="Unknown device")
    browser: Mapped[str] = mapped_column(String(120), default="Unknown browser")
    user_agent: Mapped[str] = mapped_column(String(500), default="")
    # Only populated by a real geo-IP lookup; left NULL rather than guessed.
    location: Mapped[str | None] = mapped_column(String(160), nullable=True)

    active: Mapped[bool] = mapped_column(Boolean, default=True, index=True)
    created_at: Mapped[datetime] = mapped_column(DateTime, default=_utcnow, index=True)
    last_seen_at: Mapped[datetime | None] = mapped_column(DateTime, nullable=True)
    expires_at: Mapped[datetime] = mapped_column(DateTime, default=_utcnow)
    ended_at: Mapped[datetime | None] = mapped_column(DateTime, nullable=True)
    ended_by: Mapped[str | None] = mapped_column(String(160), nullable=True)


class LoginHistory(Base):
    """Every authentication attempt, successful or not.

    `user_id` is nullable on purpose: a failed attempt against an address that
    does not exist still has to be recorded, and that is exactly the attempt
    worth alerting on.
    """

    __tablename__ = "login_history"

    id: Mapped[int] = mapped_column(primary_key=True)
    login_id: Mapped[str] = mapped_column(String(40), unique=True, index=True)

    user_id: Mapped[int | None] = mapped_column(
        ForeignKey("users.id", ondelete="SET NULL"), nullable=True, index=True
    )
    email: Mapped[str] = mapped_column(String(255), default="", index=True)

    ip_address: Mapped[str] = mapped_column(String(64), default="")
    user_agent: Mapped[str] = mapped_column(String(500), default="")
    location: Mapped[str | None] = mapped_column(String(160), nullable=True)

    success: Mapped[bool] = mapped_column(Boolean, default=False, index=True)
    reason: Mapped[str | None] = mapped_column(String(200), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime, default=_utcnow, index=True)


class SecurityEvent(Base):
    """A security finding raised by `security_monitor` from real signals.

    `fingerprint` de-duplicates: re-detecting the same condition updates the
    existing open event instead of stacking identical rows the operator then
    has to acknowledge one by one.
    """

    __tablename__ = "security_events"

    id: Mapped[int] = mapped_column(primary_key=True)
    event_id: Mapped[str] = mapped_column(String(40), unique=True, index=True)

    # Info | Low | Medium | High | Critical
    severity: Mapped[str] = mapped_column(String(16), default="Info", index=True)
    # Authentication | Authorization | API | System | Threat
    category: Mapped[str] = mapped_column(String(24), default="System", index=True)

    title: Mapped[str] = mapped_column(String(200), nullable=False)
    description: Mapped[str] = mapped_column(Text, default="")
    fingerprint: Mapped[str] = mapped_column(String(160), default="", index=True)
    meta: Mapped[dict] = mapped_column(JSON, default=dict)

    acknowledged: Mapped[bool] = mapped_column(Boolean, default=False, index=True)
    acknowledged_by: Mapped[str | None] = mapped_column(String(160), nullable=True)
    acknowledged_at: Mapped[datetime | None] = mapped_column(DateTime, nullable=True)

    created_at: Mapped[datetime] = mapped_column(DateTime, default=_utcnow, index=True)
    updated_at: Mapped[datetime] = mapped_column(DateTime, default=_utcnow, onupdate=_utcnow)


class PlatformSetting(Base):
    """A single configuration value, grouped by category for the settings UI.

    Values are stored as text and typed by `value_type` so the UI can pick the
    right control. `secret` marks a value that is write-only over the API — the
    read path returns a mask, never the stored string.
    """

    __tablename__ = "platform_settings"

    id: Mapped[int] = mapped_column(primary_key=True)
    key: Mapped[str] = mapped_column(String(120), unique=True, index=True)

    category: Mapped[str] = mapped_column(String(60), default="General", index=True)
    value: Mapped[str] = mapped_column(Text, default="")
    # string | boolean | number | secret
    value_type: Mapped[str] = mapped_column(String(20), default="string")
    description: Mapped[str] = mapped_column(Text, default="")

    editable: Mapped[bool] = mapped_column(Boolean, default=True)
    secret: Mapped[bool] = mapped_column(Boolean, default=False)
    # True when the setting mirrors an environment variable the process read at
    # boot; the UI warns that a restart is needed for it to take effect.
    restart_required: Mapped[bool] = mapped_column(Boolean, default=False)

    updated_by: Mapped[str | None] = mapped_column(String(160), nullable=True)
    updated_at: Mapped[datetime] = mapped_column(DateTime, default=_utcnow, onupdate=_utcnow)


class License(Base):
    """Platform entitlement. Limits are enforced by `license_service`."""

    __tablename__ = "licenses"

    id: Mapped[int] = mapped_column(primary_key=True)
    license_id: Mapped[str] = mapped_column(String(40), unique=True, index=True)

    # Community | Professional | Enterprise
    edition: Mapped[str] = mapped_column(String(20), default="Community")
    issued_to: Mapped[str] = mapped_column(String(160), default="")

    max_users: Mapped[int] = mapped_column(Integer, default=25)
    max_agents: Mapped[int] = mapped_column(Integer, default=50)
    max_workflows: Mapped[int] = mapped_column(Integer, default=50)

    expires_at: Mapped[datetime | None] = mapped_column(DateTime, nullable=True)
    active: Mapped[bool] = mapped_column(Boolean, default=True)
    created_at: Mapped[datetime] = mapped_column(DateTime, default=_utcnow)
