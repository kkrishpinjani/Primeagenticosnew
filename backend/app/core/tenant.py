"""Multi-tenancy: request-scoped organisation context and query scoping.

`User.organization_id` is the tenant anchor. This module makes it usable:

* `TenantContext` carries the current organisation for the life of a request,
  in a `ContextVar` so it survives across `await` boundaries and never leaks
  between concurrently-served requests.
* `scoped()` narrows a SELECT to the active tenant, and is a no-op for models
  that have no tenant column — which is most of them today.

**On completeness.** Adding `organization_id` to every table and back-filling it
is a migration this codebase is not ready for, and a half-applied tenant filter
is worse than none: it reads as isolation while leaking. So the design is
explicit instead — a model opts in by declaring `__tenant_column__`, and
`TENANT_SCOPED_MODELS` is the audited list of what is actually isolated.
Anything absent from that list is shared across tenants by design, not by
accident.
"""

import logging
from contextvars import ContextVar
from dataclasses import dataclass

from sqlalchemy import Select
from sqlalchemy.orm import Session

log = logging.getLogger(__name__)


@dataclass(frozen=True)
class TenantContext:
    """Identity of the organisation a request is acting for."""

    organization_id: int | None
    organization_slug: str = ""
    # A superuser may deliberately read across tenants (support, migration).
    # Recorded so an audit can distinguish that from a scoping bug.
    is_superuser: bool = False

    @property
    def is_scoped(self) -> bool:
        return self.organization_id is not None and not self.is_superuser


# Default is an unscoped context: background jobs and startup tasks have no
# request behind them and legitimately see everything.
_current: ContextVar[TenantContext] = ContextVar(
    "tenant_context", default=TenantContext(organization_id=None)
)


def current_tenant() -> TenantContext:
    return _current.get()


def set_tenant(context: TenantContext):
    """Bind a tenant to this context. Returns the token needed to reset it."""
    return _current.set(context)


def reset_tenant(token) -> None:
    _current.reset(token)


class tenant_scope:
    """Context manager for a block of work on behalf of one tenant.

        with tenant_scope(TenantContext(organization_id=3)):
            ...

    Used by workers, which have no HTTP request to carry the context for them.
    """

    def __init__(self, context: TenantContext) -> None:
        self._context = context
        self._token = None

    def __enter__(self) -> TenantContext:
        self._token = set_tenant(self._context)
        return self._context

    def __exit__(self, *exc) -> bool:
        if self._token is not None:
            reset_tenant(self._token)
        return False


def tenant_from_user(user) -> TenantContext:
    """Build the context implied by an authenticated user."""
    return TenantContext(
        organization_id=getattr(user, "organization_id", None),
        organization_slug=(
            user.organization.slug if getattr(user, "organization", None) else ""
        ),
        is_superuser=bool(getattr(user, "is_superuser", False)),
    )


# ------------------------------------------------------------------ Scoping

def tenant_column(model):
    """The model's tenant column, or None when it is not tenant-scoped."""
    name = getattr(model, "__tenant_column__", None)
    if not name:
        return None
    return getattr(model, name, None)


def scoped(stmt: Select, model, context: TenantContext | None = None) -> Select:
    """
    Narrow a SELECT to the active tenant.

    Returns the statement unchanged when the model is not tenant-scoped or the
    context is unscoped, so callers can apply it unconditionally.
    """
    ctx = context or current_tenant()
    if not ctx.is_scoped:
        return stmt

    column = tenant_column(model)
    if column is None:
        return stmt

    # Rows created before tenancy existed have a NULL tenant; they stay visible
    # rather than vanishing from every list the moment this is switched on.
    return stmt.where((column == ctx.organization_id) | (column.is_(None)))


def assign_tenant(instance, context: TenantContext | None = None) -> None:
    """Stamp a new row with the active tenant, if the model supports it."""
    ctx = context or current_tenant()
    if ctx.organization_id is None:
        return

    name = getattr(type(instance), "__tenant_column__", None)
    if name and getattr(instance, name, None) is None:
        setattr(instance, name, ctx.organization_id)


def owns(instance, context: TenantContext | None = None) -> bool:
    """Whether the active tenant may act on this row."""
    ctx = context or current_tenant()
    if not ctx.is_scoped:
        return True

    name = getattr(type(instance), "__tenant_column__", None)
    if not name:
        return True

    owner = getattr(instance, name, None)
    # Untenanted legacy rows are treated as shared rather than forbidden.
    return owner is None or owner == ctx.organization_id


def organisation_users(db: Session, context: TenantContext | None = None):
    """Users belonging to the active tenant."""
    from sqlalchemy import select

    from app.models.user import User

    ctx = context or current_tenant()
    stmt = select(User)
    if ctx.is_scoped:
        stmt = stmt.where(User.organization_id == ctx.organization_id)
    return stmt


# The audited list of what is genuinely isolated. Extend it by adding
# `__tenant_column__ = "organization_id"` to the model *and* naming it here, so
# the two can never drift.
TENANT_SCOPED_MODELS: tuple[str, ...] = ("User",)
