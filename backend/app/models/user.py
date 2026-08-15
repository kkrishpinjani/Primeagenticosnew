"""Identity models: Organization, Role, User.

Roles started as a small fixed set (admin / operator / viewer). Sprint 6 turned
them into a real permission matrix: `Role.permissions` is the grant list and
`User.roles` carries multi-role assignment, both defined in `app.models.admin`.

`User.role_id` survives alongside `User.roles` on purpose. Every authorisation
check in the codebase reads `user.role_name`, which comes off that single FK;
the multi-role table is additive, and the service layer mirrors the first
assigned role back into `role_id` so the two can never disagree.
"""

from datetime import UTC, datetime

from sqlalchemy import Boolean, DateTime, ForeignKey, Integer, String, Text, UniqueConstraint
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.db.session import Base
from app.models.admin import Permission, role_permissions, user_roles


def _utcnow() -> datetime:
    return datetime.now(UTC)


class Organization(Base):
    __tablename__ = "organizations"

    id: Mapped[int] = mapped_column(primary_key=True)
    name: Mapped[str] = mapped_column(String(120), nullable=False)
    slug: Mapped[str] = mapped_column(String(80), unique=True, nullable=False, index=True)
    plan: Mapped[str] = mapped_column(String(40), default="enterprise")
    description: Mapped[str | None] = mapped_column(Text, nullable=True)
    is_active: Mapped[bool] = mapped_column(Boolean, default=True)
    created_at: Mapped[datetime] = mapped_column(DateTime, default=_utcnow)
    updated_at: Mapped[datetime] = mapped_column(DateTime, default=_utcnow, onupdate=_utcnow)

    # Nullable: organisations predate tenants, and an unassigned organisation is
    # a valid state rather than a broken one.
    tenant_id: Mapped[int | None] = mapped_column(
        ForeignKey("tenants.id"), nullable=True, index=True
    )

    users: Mapped[list["User"]] = relationship(back_populates="organization")


class Role(Base):
    __tablename__ = "roles"

    id: Mapped[int] = mapped_column(primary_key=True)
    # Also the public `roleId` in the API — a stable slug beats exposing the
    # surrogate key, which changes whenever the database is rebuilt.
    name: Mapped[str] = mapped_column(String(40), unique=True, nullable=False, index=True)
    label: Mapped[str] = mapped_column(String(80), nullable=False)
    description: Mapped[str | None] = mapped_column(Text, nullable=True)

    # Built-in roles the platform depends on. Deleting one would lock every
    # holder out of their own console, so the service layer refuses.
    system_role: Mapped[bool] = mapped_column(Boolean, default=False)
    # Assigned to new users when no role is named.
    is_default: Mapped[bool] = mapped_column(Boolean, default=False)
    # Grants inherited from another role, by name. One level only: a cycle here
    # would hang effective-permission resolution.
    inherits_from: Mapped[str | None] = mapped_column(String(40), nullable=True)

    users: Mapped[list["User"]] = relationship(back_populates="role")
    permissions: Mapped[list[Permission]] = relationship(
        secondary=role_permissions, back_populates="roles", lazy="selectin"
    )


class User(Base):
    __tablename__ = "users"
    __table_args__ = (UniqueConstraint("email", name="uq_users_email"),)

    # Declares the tenant anchor to app.core.tenant. A model without this is
    # shared across tenants; see TENANT_SCOPED_MODELS for the audited list.
    __tenant_column__ = "organization_id"

    id: Mapped[int] = mapped_column(primary_key=True)
    email: Mapped[str] = mapped_column(String(255), nullable=False, index=True)
    full_name: Mapped[str] = mapped_column(String(160), nullable=False)
    hashed_password: Mapped[str] = mapped_column(String(255), nullable=False)
    job_title: Mapped[str | None] = mapped_column(String(120), nullable=True)
    avatar_url: Mapped[str | None] = mapped_column(String(500), nullable=True)

    is_active: Mapped[bool] = mapped_column(Boolean, default=True)
    is_superuser: Mapped[bool] = mapped_column(Boolean, default=False)

    # Active | Inactive | Pending | Suspended | Locked.
    #
    # `is_active` remains the authorisation gate — login and authentication both
    # read it, and nothing else may be allowed to diverge from it. `status` is
    # the richer administrative state layered on top: every value except
    # 'Active' implies is_active=False, and the service layer keeps them in step.
    status: Mapped[str] = mapped_column(String(20), default="Active", index=True)

    # Set when a lockout threshold is crossed; cleared on a successful sign-in.
    failed_login_count: Mapped[int] = mapped_column(Integer, default=0)
    locked_at: Mapped[datetime | None] = mapped_column(DateTime, nullable=True)
    # Forces a password change on next sign-in after an administrative reset.
    must_change_password: Mapped[bool] = mapped_column(Boolean, default=False)

    role_id: Mapped[int | None] = mapped_column(ForeignKey("roles.id"), nullable=True)
    organization_id: Mapped[int | None] = mapped_column(
        ForeignKey("organizations.id"), nullable=True
    )

    created_at: Mapped[datetime] = mapped_column(DateTime, default=_utcnow)
    updated_at: Mapped[datetime] = mapped_column(DateTime, default=_utcnow, onupdate=_utcnow)
    last_login_at: Mapped[datetime | None] = mapped_column(DateTime, nullable=True)

    role: Mapped["Role | None"] = relationship(back_populates="users", lazy="joined")
    organization: Mapped["Organization | None"] = relationship(
        back_populates="users", lazy="joined"
    )
    # Additional roles beyond the primary one in `role_id`.
    roles: Mapped[list["Role"]] = relationship(secondary=user_roles, lazy="selectin")

    @property
    def role_name(self) -> str:
        return self.role.name if self.role else "viewer"

    @property
    def role_names(self) -> list[str]:
        """Every role held, primary first and without duplicates."""
        names = [self.role.name] if self.role else []
        names += [r.name for r in self.roles if not self.role or r.name != self.role.name]
        return names

    @property
    def permission_ids(self) -> list[str]:
        """Effective grants across all roles held, including inherited ones."""
        granted: set[str] = set()
        for role in ([self.role] if self.role else []) + list(self.roles):
            if role is not None:
                granted.update(p.permission_id for p in role.permissions)
        return sorted(granted)
