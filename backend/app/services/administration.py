"""Administration & Security Center services (Sprint 6).

The Sprint 6 brief maps each UI module to its own backend file (`rbac.py`,
`api_key_service.py`, `security_monitor.py`, …). This codebase had already
consolidated administration into `platform_service.AdminService`, so the
services live here as separate classes in one module rather than as ten files
holding a class each — same separation of concerns, no second `AdminService`
for a future reader to have to choose between. `platform_service` keeps the
user and API-key basics it already owned; this module extends them.

Everything reported here is derived from a real row. Where the platform cannot
yet observe something — geo-location for a session, MFA enrolment — the field
is returned null or explicitly flagged 'not assessed' rather than filled with a
plausible-looking value.
"""

from __future__ import annotations

import logging
import secrets
from datetime import UTC, datetime, timedelta

from sqlalchemy import func, or_, select
from sqlalchemy.orm import Session

from app.core.config import settings
from app.core.errors import HTTPException, status
from app.core.security import hash_password
from app.models.admin import (
    License,
    LoginHistory,
    Permission,
    PlatformSetting,
    SecurityEvent,
    Tenant,
    UserSession,
)
from app.models.agent import Agent, public_id
from app.models.knowledge import KnowledgeDocument
from app.models.platform import ApiKey, AuditLog
from app.models.user import Organization, Role, User
from app.models.workflow import Workflow
from app.services.platform_service import record_audit

log = logging.getLogger(__name__)

# A failed-login count at or above this within the window raises a security
# event and locks the account. Five is the usual compromise between stopping
# credential stuffing and locking out someone with a sticky caps-lock key.
FAILED_LOGIN_THRESHOLD = 5
FAILED_LOGIN_WINDOW = timedelta(minutes=15)
# Keys inside this window are reported as "expiring" so they can be rotated
# before anything calling them starts failing.
KEY_EXPIRY_WARNING = timedelta(days=14)


def _now() -> datetime:
    """Naive UTC, matching how every existing timestamp column is written."""
    return datetime.now(UTC).replace(tzinfo=None)


def _naive(value: datetime | None) -> datetime | None:
    if value is None:
        return None
    return value.replace(tzinfo=None) if value.tzinfo else value


# ======================================================================
# RBAC
# ======================================================================
class RbacService:
    """Roles, permissions and their assignment to users."""

    def permissions(self, db: Session) -> list[Permission]:
        return list(db.scalars(select(Permission).order_by(Permission.resource, Permission.action)))

    def roles(self, db: Session) -> list[Role]:
        return list(db.scalars(select(Role).order_by(Role.name)))

    def role_user_counts(self, db: Session) -> dict[int, int]:
        """Holders per role, counting both the primary FK and the M2M table."""
        counts: dict[int, int] = {}
        primary = db.execute(
            select(User.role_id, func.count(User.id))
            .where(User.role_id.is_not(None))
            .group_by(User.role_id)
        ).all()
        for role_id, total in primary:
            counts[role_id] = total

        from app.models.admin import user_roles

        secondary = db.execute(
            select(user_roles.c.role_id, func.count(user_roles.c.user_id)).group_by(
                user_roles.c.role_id
            )
        ).all()
        for role_id, total in secondary:
            counts[role_id] = max(counts.get(role_id, 0), total)
        return counts

    def get_role(self, db: Session, role_id: str) -> Role:
        role = db.scalar(select(Role).where(Role.name == role_id))
        if not role:
            raise HTTPException(status_code=404, detail=f"Role '{role_id}' was not found")
        return role

    def effective_permissions(self, db: Session, role: Role) -> list[str]:
        """A role's own grants plus those of the role it inherits from."""
        granted = {p.permission_id for p in role.permissions}
        if role.inherits_from:
            parent = db.scalar(select(Role).where(Role.name == role.inherits_from))
            if parent:
                granted.update(p.permission_id for p in parent.permissions)
        return sorted(granted)

    def create_role(self, db: Session, data, actor: str) -> Role:
        slug = _slugify(data.name)
        if db.scalar(select(Role).where(Role.name == slug)):
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail=f"A role named '{data.name}' already exists.",
            )
        if data.inheritsFrom and data.inheritsFrom == slug:
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                detail="A role cannot inherit from itself.",
            )

        role = Role(
            name=slug,
            label=data.name,
            description=data.description or "",
            system_role=False,
            is_default=bool(data.isDefault),
            inherits_from=data.inheritsFrom or None,
        )
        role.permissions = self._resolve_permissions(db, data.permissions)
        db.add(role)
        if role.is_default:
            self._clear_other_defaults(db, role)
        db.commit()
        db.refresh(role)
        record_audit(
            db, actor=actor, action="role.create", target=role.label,
            resource="role", resource_id=role.name,
            detail=f"Created role '{role.label}' with {len(role.permissions)} permission(s)",
        )
        return role

    def update_role(self, db: Session, role_id: str, data, actor: str) -> Role:
        role = self.get_role(db, role_id)

        if data.name is not None:
            # The slug is the identifier the frontend holds and every
            # assignment references; renaming the label is safe, renaming the
            # slug is not.
            role.label = data.name
        if data.description is not None:
            role.description = data.description
        if data.inheritsFrom is not None:
            if data.inheritsFrom == role.name:
                raise HTTPException(
                    status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                    detail="A role cannot inherit from itself.",
                )
            role.inherits_from = data.inheritsFrom or None
        if data.permissions is not None:
            if role.system_role and role.name == "admin":
                raise HTTPException(
                    status_code=status.HTTP_409_CONFLICT,
                    detail="The administrator role's permissions cannot be reduced.",
                )
            role.permissions = self._resolve_permissions(db, data.permissions)
        if data.isDefault is not None:
            role.is_default = data.isDefault
            if role.is_default:
                self._clear_other_defaults(db, role)

        db.commit()
        db.refresh(role)
        record_audit(
            db, actor=actor, action="role.update", target=role.label,
            resource="role", resource_id=role.name,
        )
        return role

    def delete_role(self, db: Session, role_id: str, actor: str) -> None:
        role = self.get_role(db, role_id)
        if role.system_role:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail=f"'{role.label}' is a system role and cannot be deleted.",
            )
        holders = self.role_user_counts(db).get(role.id, 0)
        if holders:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail=(
                    f"{holders} user(s) still hold '{role.label}'. "
                    "Reassign them before deleting the role."
                ),
            )
        label = role.label
        db.delete(role)
        db.commit()
        record_audit(
            db, actor=actor, action="role.delete", target=label,
            resource="role", resource_id=role_id,
        )

    def assign_roles(self, db: Session, user_id: str, role_ids: list[str], actor: str) -> User:
        user = _get_user(db, user_id)
        roles = list(db.scalars(select(Role).where(Role.name.in_(role_ids)))) if role_ids else []

        unknown = set(role_ids) - {r.name for r in roles}
        if unknown:
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                detail=f"Unknown role(s): {', '.join(sorted(unknown))}",
            )

        # Refuse to strip the last administrator of their own access — the
        # resulting state is unrecoverable through the UI.
        if user.is_superuser and "admin" not in role_ids:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail="A superuser must keep the administrator role.",
            )

        user.roles = roles
        # Keep the single-FK primary role in step: it is what `role_name`, and
        # therefore every permission check, reads.
        user.role_id = roles[0].id if roles else None
        db.commit()
        db.refresh(user)
        record_audit(
            db, actor=actor, action="user.roles.assign", target=user.email,
            resource="user", resource_id=str(user.id),
            detail=f"Roles set to: {', '.join(role_ids) or 'none'}",
            meta={"roleIds": role_ids},
        )
        return user

    # -------------------------------------------------------------- internals
    def _resolve_permissions(self, db: Session, permission_ids: list[str]) -> list[Permission]:
        if not permission_ids:
            return []
        found = list(
            db.scalars(select(Permission).where(Permission.permission_id.in_(permission_ids)))
        )
        unknown = set(permission_ids) - {p.permission_id for p in found}
        if unknown:
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                detail=f"Unknown permission(s): {', '.join(sorted(unknown))}",
            )
        return found

    def _clear_other_defaults(self, db: Session, keep: Role) -> None:
        for other in db.scalars(select(Role).where(Role.is_default.is_(True), Role.id != keep.id)):
            other.is_default = False


def _slugify(value: str) -> str:
    out = "".join(c if c.isalnum() else "-" for c in (value or "").strip().lower())
    while "--" in out:
        out = out.replace("--", "-")
    return out.strip("-")[:40] or "role"


def _get_user(db: Session, user_id: str) -> User:
    try:
        pk = int(user_id)
    except (TypeError, ValueError):
        raise HTTPException(status_code=404, detail="User not found") from None
    user = db.get(User, pk)
    if not user:
        raise HTTPException(status_code=404, detail="User not found")
    return user


# ======================================================================
# Users (lifecycle beyond what platform_service.AdminService covers)
# ======================================================================
class UserAdminService:
    def get(self, db: Session, user_id: str) -> User:
        return _get_user(db, user_id)

    def create(self, db: Session, data, actor: str) -> User:
        email = data.email.lower().strip()
        if db.scalar(select(User).where(User.email == email)):
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail=f"{email} is already registered.",
            )

        license_service.assert_can_add_user(db)

        org = (
            db.scalar(select(Organization).where(Organization.slug == data.organizationId))
            if data.organizationId
            else None
        )
        if data.organizationId and not org:
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                detail=f"Unknown organisation '{data.organizationId}'.",
            )

        role_ids = data.roleIds or _default_role_names(db)
        roles = list(db.scalars(select(Role).where(Role.name.in_(role_ids)))) if role_ids else []

        # No password means an invited account: it gets an unguessable random
        # hash so the row is never usable until a reset is performed.
        password = data.password or secrets.token_urlsafe(32)
        status_value = data.status if data.password else "Pending"

        from app.schemas.admin import join_name

        user = User(
            email=email,
            full_name=join_name(data.firstName, data.lastName),
            hashed_password=hash_password(password),
            job_title=data.jobTitle or None,
            organization_id=org.id if org else None,
            role_id=roles[0].id if roles else None,
            status=status_value,
            is_active=status_value == "Active",
            must_change_password=data.password is None,
        )
        user.roles = roles
        db.add(user)
        db.commit()
        db.refresh(user)

        record_audit(
            db, actor=actor, action="user.create", target=user.email,
            resource="user", resource_id=str(user.id),
            detail=f"Created {user.full_name} as {', '.join(user.role_names) or 'no role'}",
        )
        return user

    def update(self, db: Session, user_id: str, data, actor: str) -> User:
        user = _get_user(db, user_id)
        from app.schemas.admin import join_name, split_name

        first, last = split_name(user.full_name)
        if data.firstName is not None or data.lastName is not None:
            user.full_name = join_name(
                data.firstName if data.firstName is not None else first,
                data.lastName if data.lastName is not None else last,
            )
        if data.email is not None:
            candidate = data.email.lower().strip()
            clash = db.scalar(select(User).where(User.email == candidate, User.id != user.id))
            if clash:
                raise HTTPException(
                    status_code=status.HTTP_409_CONFLICT,
                    detail=f"{candidate} is already registered to another account.",
                )
            user.email = candidate
        if data.jobTitle is not None:
            user.job_title = data.jobTitle or None
        if data.organizationId is not None:
            org = (
                db.scalar(select(Organization).where(Organization.slug == data.organizationId))
                if data.organizationId
                else None
            )
            if data.organizationId and not org:
                raise HTTPException(
                    status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                    detail=f"Unknown organisation '{data.organizationId}'.",
                )
            user.organization_id = org.id if org else None
        if data.roleIds is not None:
            rbac_service.assign_roles(db, user_id, data.roleIds, actor)
            db.refresh(user)
        if data.status is not None:
            self._apply_status(db, user, data.status)

        db.commit()
        db.refresh(user)
        record_audit(
            db, actor=actor, action="user.update", target=user.email,
            resource="user", resource_id=str(user.id),
        )
        return user

    def set_status(self, db: Session, user_id: str, new_status: str, actor: str) -> User:
        user = _get_user(db, user_id)
        self._apply_status(db, user, new_status)
        db.commit()
        db.refresh(user)
        record_audit(
            db, actor=actor, action=f"user.{new_status.lower()}", target=user.email,
            resource="user", resource_id=str(user.id),
            detail=f"Status set to {new_status}",
        )
        if new_status in {"Suspended", "Locked", "Inactive"}:
            # Access is only genuinely withdrawn once the live sessions go too.
            session_service.terminate_for_user(db, user.id, actor=actor, reason=new_status)
        return user

    def delete(self, db: Session, user_id: str, actor: str) -> None:
        user = _get_user(db, user_id)
        if user.is_superuser:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail="A superuser cannot be deleted — you would lock yourself out.",
            )
        email = user.email
        session_service.terminate_for_user(db, user.id, actor=actor, reason="Account deleted")
        db.delete(user)
        db.commit()
        record_audit(
            db, actor=actor, action="user.delete", target=email,
            resource="user", resource_id=user_id,
        )

    def reset_password(self, db: Session, user_id: str, new_password: str | None, actor: str):
        user = _get_user(db, user_id)
        generated = None
        if not new_password:
            generated = f"Prime-{secrets.token_urlsafe(9)}"
            new_password = generated

        user.hashed_password = hash_password(new_password)
        user.must_change_password = True
        user.failed_login_count = 0
        user.locked_at = None
        if user.status == "Locked":
            user.status = "Active"
            user.is_active = True
        db.commit()

        # A password change invalidates every session held under the old one.
        session_service.terminate_for_user(db, user.id, actor=actor, reason="Password reset")
        record_audit(
            db, actor=actor, action="user.password.reset", target=user.email,
            resource="user", resource_id=str(user.id),
            detail="Administrative password reset; all sessions terminated",
        )
        security_monitor.raise_event(
            db,
            severity="Medium",
            category="Authentication",
            title="Administrative password reset",
            description=f"{actor} reset the password for {user.email}.",
            fingerprint=f"password-reset:{user.id}:{_now().date()}",
        )
        return user, generated

    def bulk(self, db: Session, data, actor: str):
        users = [
            db.get(User, int(uid))
            for uid in data.userIds
            if str(uid).isdigit()
        ]
        found = [u for u in users if u is not None]
        skipped: list[str] = []
        affected = 0

        for user in found:
            if user.is_superuser and data.action in {"disable", "suspend", "delete"}:
                skipped.append(user.email)
                continue

            if data.action == "enable":
                self._apply_status(db, user, "Active")
            elif data.action == "disable":
                self._apply_status(db, user, "Inactive")
            elif data.action == "suspend":
                self._apply_status(db, user, "Suspended")
            elif data.action == "delete":
                session_service.terminate_for_user(db, user.id, actor=actor, reason="Bulk delete")
                db.delete(user)
            elif data.action == "assignRole":
                if not data.roleId:
                    raise HTTPException(
                        status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                        detail="A roleId is required for the assignRole action.",
                    )
                role = rbac_service.get_role(db, data.roleId)
                user.roles = [role]
                user.role_id = role.id
            affected += 1

        db.commit()
        record_audit(
            db, actor=actor, action=f"user.bulk.{data.action}", target=f"{affected} user(s)",
            resource="user", resource_id=",".join(data.userIds[:20]),
            detail=f"Bulk {data.action} affected {affected}, skipped {len(skipped)}",
        )
        message = f"{affected} user(s) updated."
        if skipped:
            message += f" Skipped {len(skipped)} superuser account(s)."
        return affected, skipped, message

    def _apply_status(self, db: Session, user: User, new_status: str) -> None:
        if user.is_superuser and new_status != "Active":
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail="A superuser cannot be deactivated — you would lock yourself out.",
            )
        user.status = new_status
        # `is_active` stays the single authorisation gate; only 'Active' opens it.
        user.is_active = new_status == "Active"
        if new_status == "Active":
            user.failed_login_count = 0
            user.locked_at = None
        elif new_status == "Locked":
            user.locked_at = _now()


def _default_role_names(db: Session) -> list[str]:
    default = db.scalar(select(Role).where(Role.is_default.is_(True)))
    return [default.name] if default else []


# ======================================================================
# Organisations & tenants
# ======================================================================
class TenantService:
    def organizations(self, db: Session) -> list[dict]:
        rows = db.execute(
            select(Organization, func.count(User.id))
            .outerjoin(User, User.organization_id == Organization.id)
            .group_by(Organization.id)
            .order_by(Organization.name)
        ).all()

        tenants = {t.id: t for t in db.scalars(select(Tenant))}
        return [
            {
                "organizationId": org.slug,
                "name": org.name,
                "description": org.description,
                "tenantId": tenants[org.tenant_id].tenant_id if org.tenant_id in tenants else "",
                "plan": org.plan,
                "isActive": org.is_active,
                "userCount": count,
                "createdAt": org.created_at,
                "updatedAt": org.updated_at or org.created_at,
            }
            for org, count in rows
        ]

    def tenants(self, db: Session) -> list[dict]:
        """Tenants with live consumption counts.

        Users are counted through their organisation. Workflows and storage are
        platform-wide today — nothing links them to a tenant yet — so they are
        reported against the tenant only when exactly one exists, and as 0
        otherwise rather than dividing a global number arbitrarily.
        """
        tenant_rows = list(db.scalars(select(Tenant).order_by(Tenant.name)))
        if not tenant_rows:
            return []

        user_counts = dict(
            db.execute(
                select(Organization.tenant_id, func.count(User.id))
                .outerjoin(User, User.organization_id == Organization.id)
                .where(Organization.tenant_id.is_not(None))
                .group_by(Organization.tenant_id)
            ).all()
        )

        single = len(tenant_rows) == 1
        workflow_total = db.scalar(select(func.count()).select_from(Workflow)) or 0
        storage_bytes = db.scalar(select(func.coalesce(func.sum(KnowledgeDocument.size_bytes), 0))) or 0

        return [
            {
                "tenantId": t.tenant_id,
                "name": t.name,
                "plan": t.plan if t.plan in {"Community", "Professional", "Enterprise"} else "Enterprise",
                "active": t.active,
                "userCount": user_counts.get(t.id, 0),
                "workflowCount": workflow_total if single else 0,
                "storageUsedGB": round(storage_bytes / (1024**3), 4) if single else 0.0,
                "createdAt": t.created_at,
            }
            for t in tenant_rows
        ]


# ======================================================================
# Sessions
# ======================================================================
class SessionService:
    """Server-side session records backing the JWT.

    The access token carries `sid`; `core.authentication` refuses a token whose
    session is inactive. That is what makes termination real rather than
    cosmetic — without it, a revoked token would keep working until it expired.
    """

    def start(
        self, db: Session, user: User, *, ip: str, user_agent: str, ttl_minutes: int | None = None
    ) -> UserSession:
        minutes = ttl_minutes or settings.ACCESS_TOKEN_EXPIRE_MINUTES
        device, browser = _parse_user_agent(user_agent)
        record = UserSession(
            session_id=public_id("ses"),
            user_id=user.id,
            ip_address=ip or "",
            device=device,
            browser=browser,
            user_agent=(user_agent or "")[:500],
            # No geo-IP provider is configured, so location stays NULL rather
            # than being invented from the address.
            location=None,
            active=True,
            created_at=_now(),
            last_seen_at=_now(),
            expires_at=_now() + timedelta(minutes=minutes),
        )
        db.add(record)
        db.commit()
        db.refresh(record)
        return record

    def get(self, db: Session, session_id: str) -> UserSession | None:
        return db.scalar(select(UserSession).where(UserSession.session_id == session_id))

    def is_valid(self, db: Session, session_id: str) -> bool:
        record = self.get(db, session_id)
        if record is None or not record.active:
            return False
        return True

    def touch(self, db: Session, session_id: str) -> None:
        record = self.get(db, session_id)
        if record and record.active:
            record.last_seen_at = _now()
            db.commit()

    def extend(self, db: Session, session_id: str, minutes: int) -> None:
        record = self.get(db, session_id)
        if record and record.active:
            record.expires_at = _now() + timedelta(minutes=minutes)
            record.last_seen_at = _now()
            db.commit()

    def list(self, db: Session, *, active_only: bool = False) -> list[tuple[UserSession, User | None]]:
        self.expire_elapsed(db)
        stmt = select(UserSession, User).outerjoin(User, User.id == UserSession.user_id)
        if active_only:
            stmt = stmt.where(UserSession.active.is_(True))
        stmt = stmt.order_by(UserSession.created_at.desc()).limit(500)
        return [(row[0], row[1]) for row in db.execute(stmt).all()]

    def expire_elapsed(self, db: Session) -> int:
        """Close sessions whose expiry has passed. Keeps 'active' honest."""
        stale = list(
            db.scalars(
                select(UserSession).where(
                    UserSession.active.is_(True), UserSession.expires_at < _now()
                )
            )
        )
        for record in stale:
            record.active = False
            record.ended_at = _now()
            record.ended_by = "system:expired"
        if stale:
            db.commit()
        return len(stale)

    def terminate(self, db: Session, session_id: str, actor: str) -> UserSession:
        record = self.get(db, session_id)
        if not record:
            raise HTTPException(status_code=404, detail="Session not found")
        if not record.active:
            return record
        record.active = False
        record.ended_at = _now()
        record.ended_by = actor
        db.commit()
        db.refresh(record)
        record_audit(
            db, actor=actor, action="session.terminate", target=record.session_id,
            resource="session", resource_id=record.session_id,
            detail=f"Terminated session on {record.device} ({record.ip_address})",
        )
        return record

    def terminate_for_user(self, db: Session, user_id: int, *, actor: str, reason: str) -> int:
        records = list(
            db.scalars(
                select(UserSession).where(
                    UserSession.user_id == user_id, UserSession.active.is_(True)
                )
            )
        )
        for record in records:
            record.active = False
            record.ended_at = _now()
            record.ended_by = f"{actor}:{reason}"
        if records:
            db.commit()
        return len(records)


def _parse_user_agent(user_agent: str) -> tuple[str, str]:
    """Best-effort device/browser from the UA string.

    Deliberately crude — a full UA database is not worth the dependency here.
    An unrecognised agent is reported as 'Unknown', never guessed.
    """
    ua = (user_agent or "").lower()
    if not ua:
        return "Unknown device", "Unknown browser"

    if "windows" in ua:
        device = "Windows"
    elif "iphone" in ua:
        device = "iPhone"
    elif "ipad" in ua:
        device = "iPad"
    elif "android" in ua:
        device = "Android"
    elif "mac os" in ua or "macintosh" in ua:
        device = "macOS"
    elif "linux" in ua:
        device = "Linux"
    else:
        device = "Unknown device"

    # Order matters: Edge and Chrome both contain "chrome" in their UA.
    if "edg/" in ua:
        browser = "Edge"
    elif "opr/" in ua or "opera" in ua:
        browser = "Opera"
    elif "chrome" in ua:
        browser = "Chrome"
    elif "firefox" in ua:
        browser = "Firefox"
    elif "safari" in ua:
        browser = "Safari"
    elif "curl" in ua:
        browser = "curl"
    elif "python" in ua or "httpx" in ua or "requests" in ua:
        browser = "API client"
    else:
        browser = "Unknown browser"
    return device, browser


# ======================================================================
# Login history & security monitoring
# ======================================================================
class SecurityMonitor:
    # ------------------------------------------------------------- history
    def record_login(
        self,
        db: Session,
        *,
        email: str,
        success: bool,
        ip: str,
        user_agent: str,
        user_id: int | None = None,
        reason: str | None = None,
    ) -> LoginHistory:
        entry = LoginHistory(
            login_id=public_id("lgn"),
            user_id=user_id,
            email=(email or "")[:255],
            ip_address=(ip or "")[:64],
            user_agent=(user_agent or "")[:500],
            location=None,
            success=success,
            reason=reason,
            created_at=_now(),
        )
        db.add(entry)
        db.commit()

        if not success:
            self._evaluate_failed_logins(db, email=email, ip=ip, user_id=user_id)
        return entry

    def login_history(self, db: Session, limit: int = 200) -> list[LoginHistory]:
        return list(
            db.scalars(
                select(LoginHistory).order_by(LoginHistory.created_at.desc()).limit(limit)
            )
        )

    def _evaluate_failed_logins(
        self, db: Session, *, email: str, ip: str, user_id: int | None
    ) -> None:
        """Lock the account and raise an event once the threshold is crossed."""
        since = _now() - FAILED_LOGIN_WINDOW
        recent = db.scalar(
            select(func.count())
            .select_from(LoginHistory)
            .where(
                LoginHistory.email == (email or ""),
                LoginHistory.success.is_(False),
                LoginHistory.created_at >= since,
            )
        ) or 0

        if recent < FAILED_LOGIN_THRESHOLD:
            return

        self.raise_event(
            db,
            severity="High",
            category="Authentication",
            title="Repeated failed sign-in attempts",
            description=(
                f"{recent} failed attempts for {email} from {ip or 'an unknown address'} "
                f"in the last {int(FAILED_LOGIN_WINDOW.total_seconds() // 60)} minutes."
            ),
            fingerprint=f"failed-logins:{email}",
            meta={"email": email, "attempts": recent, "ip": ip},
        )

        if user_id is not None:
            user = db.get(User, user_id)
            if user and not user.is_superuser and user.status != "Locked":
                user.status = "Locked"
                user.is_active = False
                user.locked_at = _now()
                user.failed_login_count = recent
                db.commit()
                session_service.terminate_for_user(
                    db, user.id, actor="system", reason="Account locked"
                )

    # -------------------------------------------------------------- events
    def raise_event(
        self,
        db: Session,
        *,
        severity: str,
        category: str,
        title: str,
        description: str,
        fingerprint: str = "",
        meta: dict | None = None,
    ) -> SecurityEvent:
        """Create or refresh an event. Re-detection updates rather than stacks."""
        existing = (
            db.scalar(
                select(SecurityEvent).where(
                    SecurityEvent.fingerprint == fingerprint,
                    SecurityEvent.acknowledged.is_(False),
                )
            )
            if fingerprint
            else None
        )
        if existing:
            existing.description = description
            existing.severity = severity
            existing.updated_at = _now()
            existing.meta = meta or existing.meta
            db.commit()
            db.refresh(existing)
            return existing

        event = SecurityEvent(
            event_id=public_id("sec"),
            severity=severity,
            category=category,
            title=title,
            description=description,
            fingerprint=fingerprint,
            meta=meta or {},
            created_at=_now(),
            updated_at=_now(),
        )
        db.add(event)
        db.commit()
        db.refresh(event)
        log.warning("Security event [%s] %s — %s", severity, title, description)
        return event

    def events(self, db: Session, limit: int = 200) -> list[SecurityEvent]:
        self.evaluate(db)
        return list(
            db.scalars(
                select(SecurityEvent)
                .order_by(SecurityEvent.acknowledged.asc(), SecurityEvent.created_at.desc())
                .limit(limit)
            )
        )

    def acknowledge(self, db: Session, event_id: str, actor: str) -> SecurityEvent:
        event = db.scalar(select(SecurityEvent).where(SecurityEvent.event_id == event_id))
        if not event:
            raise HTTPException(status_code=404, detail="Security event not found")
        event.acknowledged = True
        event.acknowledged_by = actor
        event.acknowledged_at = _now()
        db.commit()
        db.refresh(event)
        record_audit(
            db, actor=actor, action="security.event.acknowledge", target=event.title,
            resource="security_event", resource_id=event.event_id,
        )
        return event

    # ---------------------------------------------------------- evaluation
    def evaluate(self, db: Session) -> list[SecurityEvent]:
        """Re-derive events from current state. Idempotent via fingerprints."""
        raised: list[SecurityEvent] = []

        # Keys about to expire — actionable, and silent failure otherwise.
        horizon = _now() + KEY_EXPIRY_WARNING
        expiring = list(
            db.scalars(
                select(ApiKey).where(
                    ApiKey.revoked.is_(False),
                    ApiKey.expires_at.is_not(None),
                    ApiKey.expires_at <= horizon,
                    ApiKey.expires_at > _now(),
                )
            )
        )
        for key in expiring:
            raised.append(
                self.raise_event(
                    db,
                    severity="Medium",
                    category="API",
                    title=f"API key '{key.name}' expires soon",
                    description=(
                        f"Key {key.prefix}… expires on "
                        f"{key.expires_at:%Y-%m-%d}. Rotate it before then."
                    ),
                    fingerprint=f"key-expiring:{key.key_id}",
                    meta={"apiKeyId": key.key_id},
                )
            )

        # Keys already elapsed but never revoked.
        elapsed = list(
            db.scalars(
                select(ApiKey).where(
                    ApiKey.revoked.is_(False),
                    ApiKey.expires_at.is_not(None),
                    ApiKey.expires_at <= _now(),
                )
            )
        )
        for key in elapsed:
            raised.append(
                self.raise_event(
                    db,
                    severity="Low",
                    category="API",
                    title=f"API key '{key.name}' has expired",
                    description="The key is no longer accepted. Revoke or rotate it to tidy up.",
                    fingerprint=f"key-expired:{key.key_id}",
                    meta={"apiKeyId": key.key_id},
                )
            )

        # Accounts left locked.
        locked = list(db.scalars(select(User).where(User.status == "Locked")))
        for user in locked:
            raised.append(
                self.raise_event(
                    db,
                    severity="Medium",
                    category="Authentication",
                    title=f"Account locked: {user.email}",
                    description="The account was locked after repeated failed sign-ins.",
                    fingerprint=f"account-locked:{user.id}",
                    meta={"userId": str(user.id)},
                )
            )

        # A default signing secret in a non-development environment.
        if (
            settings.ENVIRONMENT.lower() not in {"development", "dev", "test"}
            and settings.SECRET_KEY.startswith("change-me")
        ):
            raised.append(
                self.raise_event(
                    db,
                    severity="Critical",
                    category="System",
                    title="Default signing secret in use",
                    description=(
                        "SECRET_KEY is still the built-in development value. "
                        "Every issued token is forgeable until it is changed."
                    ),
                    fingerprint="default-secret-key",
                )
            )
        return raised

    # ----------------------------------------------------------- dashboard
    def dashboard(self, db: Session) -> dict:
        session_service.expire_elapsed(db)
        self.evaluate(db)

        since_24h = _now() - timedelta(hours=24)

        active_users = db.scalar(
            select(func.count()).select_from(User).where(User.is_active.is_(True))
        ) or 0
        active_sessions = db.scalar(
            select(func.count()).select_from(UserSession).where(UserSession.active.is_(True))
        ) or 0
        failed_24h = db.scalar(
            select(func.count())
            .select_from(LoginHistory)
            .where(LoginHistory.success.is_(False), LoginHistory.created_at >= since_24h)
        ) or 0
        critical = db.scalar(
            select(func.count())
            .select_from(SecurityEvent)
            .where(
                SecurityEvent.acknowledged.is_(False),
                SecurityEvent.severity.in_(["High", "Critical"]),
            )
        ) or 0
        live_keys = db.scalar(
            select(func.count()).select_from(ApiKey).where(ApiKey.revoked.is_(False))
        ) or 0
        expiring_keys = db.scalar(
            select(func.count())
            .select_from(ApiKey)
            .where(
                ApiKey.revoked.is_(False),
                ApiKey.expires_at.is_not(None),
                ApiKey.expires_at <= _now() + KEY_EXPIRY_WARNING,
            )
        ) or 0
        suspicious = db.scalar(
            select(func.count())
            .select_from(SecurityEvent)
            .where(SecurityEvent.acknowledged.is_(False), SecurityEvent.category == "Threat")
        ) or 0

        return {
            "activeUsers": active_users,
            "activeSessions": active_sessions,
            "failedLogins24h": failed_24h,
            "criticalAlerts": critical,
            "apiKeys": live_keys,
            "expiringKeys": expiring_keys,
            "suspiciousActivities": suspicious,
            # No MFA provider is wired in yet. Reporting 0 enrolled with the
            # flag off is the honest answer; a percentage here would be fiction.
            "mfaEnabled": False,
            "mfaEnrolledUsers": 0,
            "recommendations": self._recommendations(db),
            "compliance": self._compliance(db),
        }

    def _recommendations(self, db: Session) -> list[dict]:
        recs: list[dict] = []

        default_secret = settings.SECRET_KEY.startswith("change-me")
        recs.append({
            "id": "signing-secret",
            "title": "Use a generated signing secret",
            "detail": (
                "SECRET_KEY is still the development default."
                if default_secret
                else "SECRET_KEY has been changed from the built-in default."
            ),
            "severity": "Critical" if default_secret else "Info",
            "assessed": True,
            "passing": not default_secret,
        })

        never_expires = db.scalar(
            select(func.count())
            .select_from(ApiKey)
            .where(ApiKey.revoked.is_(False), ApiKey.expires_at.is_(None))
        ) or 0
        recs.append({
            "id": "key-expiry",
            "title": "Give every API key an expiry",
            "detail": (
                f"{never_expires} active key(s) never expire."
                if never_expires
                else "Every active key has an expiry date."
            ),
            "severity": "Medium" if never_expires else "Info",
            "assessed": True,
            "passing": never_expires == 0,
        })

        sso_on = bool(settings.OIDC_ISSUER)
        recs.append({
            "id": "sso",
            "title": "Federate sign-in through an identity provider",
            "detail": (
                "OIDC single sign-on is configured."
                if sso_on
                else "No OIDC issuer is set; accounts rely on local passwords."
            ),
            "severity": "Info" if sso_on else "Low",
            "assessed": True,
            "passing": sso_on,
        })

        recs.append({
            "id": "mfa",
            "title": "Require multi-factor authentication",
            "detail": "No MFA provider is integrated, so enrolment cannot be assessed.",
            "severity": "Medium",
            "assessed": False,
            "passing": False,
        })

        stale = db.scalar(
            select(func.count())
            .select_from(User)
            .where(User.is_active.is_(True), User.last_login_at.is_(None))
        ) or 0
        recs.append({
            "id": "dormant-accounts",
            "title": "Review accounts that have never signed in",
            "detail": (
                f"{stale} active account(s) have never been used."
                if stale
                else "Every active account has signed in at least once."
            ),
            "severity": "Low" if stale else "Info",
            "assessed": True,
            "passing": stale == 0,
        })
        return recs

    def _compliance(self, db: Session) -> list[dict]:
        """Control coverage, stated against what is actually observable.

        These are engineering indicators, not a certification. Anything the
        platform cannot verify is reported 'Not assessed' rather than 'Met'.
        """
        audit_count = db.scalar(select(func.count()).select_from(AuditLog)) or 0
        return [
            {
                "control": "Audit trail (SOC 2 CC7.2)",
                "status": "Met" if audit_count else "Unmet",
                "detail": f"{audit_count} audit event(s) recorded.",
            },
            {
                "control": "Access revocation (SOC 2 CC6.3)",
                "status": "Met",
                "detail": "Sessions are server-side and terminate on demand.",
            },
            {
                "control": "Credential storage (ISO 27001 A.9.4)",
                "status": "Met",
                "detail": "Passwords and API keys are stored as bcrypt hashes.",
            },
            {
                "control": "Multi-factor authentication (SOC 2 CC6.1)",
                "status": "Not assessed",
                "detail": "No MFA provider is integrated.",
            },
            {
                "control": "Encryption in transit (ISO 27001 A.13.1)",
                "status": "Not assessed",
                "detail": "TLS terminates at the ingress and is not visible here.",
            },
            {
                "control": "Data retention (GDPR Art. 5)",
                "status": "Partial",
                "detail": "Records are deletable; no automated retention schedule runs yet.",
            },
        ]


# ======================================================================
# Platform configuration
# ======================================================================
class ConfigService:
    MASK = "••••••••"

    def settings(self, db: Session) -> list[PlatformSetting]:
        return list(
            db.scalars(
                select(PlatformSetting).order_by(PlatformSetting.category, PlatformSetting.key)
            )
        )

    def to_out(self, setting: PlatformSetting) -> dict:
        from app.schemas.admin import PlatformSettingOut

        payload = PlatformSettingOut.model_validate(setting, from_attributes=True)
        if setting.secret and setting.value:
            # A stored secret is never returned. The UI shows the mask and only
            # sends a replacement when the operator types one.
            payload.value = self.MASK
        return payload.model_dump(mode="json")

    def get(self, db: Session, key: str) -> PlatformSetting:
        setting = db.scalar(select(PlatformSetting).where(PlatformSetting.key == key))
        if not setting:
            raise HTTPException(status_code=404, detail=f"Setting '{key}' was not found")
        return setting

    def update(self, db: Session, key: str, value: str, actor: str) -> PlatformSetting:
        setting = self.get(db, key)
        if not setting.editable:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail=f"'{key}' is managed by the platform and cannot be edited here.",
            )
        if setting.secret and value == self.MASK:
            # The UI round-trips the mask when the field was left alone; treat
            # that as "unchanged" instead of overwriting the secret with dots.
            return setting

        self._validate(setting, value)
        previous = self.MASK if setting.secret else setting.value
        setting.value = value
        setting.updated_by = actor
        setting.updated_at = _now()
        db.commit()
        db.refresh(setting)

        record_audit(
            db, actor=actor, action="setting.update", target=key,
            resource="setting", resource_id=key,
            detail=f"{key}: '{previous}' → '{self.MASK if setting.secret else value}'",
            meta={"key": key},
        )
        return setting

    def _validate(self, setting: PlatformSetting, value: str) -> None:
        if setting.value_type == "boolean" and value not in {"true", "false"}:
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                detail=f"'{setting.key}' expects true or false.",
            )
        if setting.value_type == "number":
            try:
                float(value)
            except (TypeError, ValueError):
                raise HTTPException(
                    status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                    detail=f"'{setting.key}' expects a number.",
                ) from None

    def value(self, db: Session, key: str, fallback: str = "") -> str:
        setting = db.scalar(select(PlatformSetting).where(PlatformSetting.key == key))
        return setting.value if setting else fallback


# ======================================================================
# Licensing
# ======================================================================
class LicenseService:
    def current(self, db: Session) -> License | None:
        return db.scalar(select(License).where(License.active.is_(True)).order_by(License.id.desc()))

    def to_out(self, db: Session, lic: License) -> dict:
        from app.schemas.admin import LicenseOut

        payload = LicenseOut.model_validate(lic, from_attributes=True)
        payload.usedUsers = db.scalar(select(func.count()).select_from(User)) or 0
        payload.usedAgents = db.scalar(select(func.count()).select_from(Agent)) or 0
        payload.usedWorkflows = db.scalar(select(func.count()).select_from(Workflow)) or 0
        if lic.expires_at and _naive(lic.expires_at) < _now():
            payload.active = False
        return payload.model_dump(mode="json")

    def assert_can_add_user(self, db: Session) -> None:
        lic = self.current(db)
        if not lic or lic.max_users <= 0:
            return
        current = db.scalar(select(func.count()).select_from(User)) or 0
        if current >= lic.max_users:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail=(
                    f"The {lic.edition} licence allows {lic.max_users} users and "
                    f"{current} exist. Upgrade the licence to add another."
                ),
            )


# ======================================================================
# API keys (lifecycle beyond create/revoke)
# ======================================================================
class ApiKeyService:
    def keys(self, db: Session) -> list[ApiKey]:
        return list(db.scalars(select(ApiKey).order_by(ApiKey.created_at.desc())))

    def get(self, db: Session, api_key_id: str) -> ApiKey:
        key = db.scalar(select(ApiKey).where(ApiKey.key_id == api_key_id))
        if not key:
            raise HTTPException(status_code=404, detail="API key not found")
        return key

    def create(self, db: Session, data, user: User) -> tuple[ApiKey, str]:
        secret = f"pa_{secrets.token_urlsafe(32)}"
        key = ApiKey(
            key_id=public_id("key"),
            name=data.name,
            key_hash=hash_password(secret),
            prefix=secret[:11],
            scopes=data.scopes or ["read"],
            owner_id=user.id,
            created_by=user.full_name,
            expires_at=(
                _now() + timedelta(days=data.expiresInDays) if data.expiresInDays else None
            ),
        )
        db.add(key)
        db.commit()
        db.refresh(key)
        record_audit(
            db, actor=user.full_name, action="apikey.create", target=key.name,
            resource="api_key", resource_id=key.key_id,
            detail=(
                f"Scopes: {', '.join(key.scopes)}; "
                + (f"expires {key.expires_at:%Y-%m-%d}" if key.expires_at else "no expiry")
            ),
        )
        return key, secret

    def rotate(self, db: Session, api_key_id: str, actor: str) -> tuple[ApiKey, str]:
        """Issue a new secret for an existing key, keeping its identity.

        The old secret stops working the moment this returns — rotation is a
        replacement, not an additional credential.
        """
        key = self.get(db, api_key_id)
        if key.revoked:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail="A revoked key cannot be rotated. Create a new one instead.",
            )

        secret = f"pa_{secrets.token_urlsafe(32)}"
        key.key_hash = hash_password(secret)
        key.prefix = secret[:11]
        key.rotated_at = _now()
        key.last_used_at = None
        db.commit()
        db.refresh(key)

        record_audit(
            db, actor=actor, action="apikey.rotate", target=key.name,
            resource="api_key", resource_id=key.key_id,
            detail="Secret rotated; the previous secret is no longer accepted.",
        )
        security_monitor.raise_event(
            db,
            severity="Info",
            category="API",
            title=f"API key '{key.name}' rotated",
            description=f"{actor} issued a new secret. The previous one stopped working.",
            fingerprint=f"key-rotated:{key.key_id}:{_now():%Y%m%d%H%M%S}",
        )
        return key, secret

    def revoke(self, db: Session, api_key_id: str, actor: str) -> ApiKey:
        key = self.get(db, api_key_id)
        key.revoked = True
        db.commit()
        db.refresh(key)
        record_audit(
            db, actor=actor, action="apikey.revoke", target=key.name,
            resource="api_key", resource_id=key.key_id,
        )
        return key

    def set_expiry(self, db: Session, api_key_id: str, days: int | None, actor: str) -> ApiKey:
        key = self.get(db, api_key_id)
        key.expires_at = _now() + timedelta(days=days) if days else None
        db.commit()
        db.refresh(key)
        record_audit(
            db, actor=actor, action="apikey.expiry", target=key.name,
            resource="api_key", resource_id=key.key_id,
            detail=f"Expiry set to {key.expires_at:%Y-%m-%d}" if key.expires_at else "Expiry removed",
        )
        return key


# ======================================================================
# Audit querying
# ======================================================================
class AuditService:
    def query(
        self,
        db: Session,
        *,
        search: str = "",
        resource: str = "",
        actor: str = "",
        outcome: str = "",
        start: datetime | None = None,
        end: datetime | None = None,
        limit: int = 500,
    ) -> list[AuditLog]:
        stmt = select(AuditLog).order_by(AuditLog.created_at.desc())

        if search:
            like = f"%{search.strip()}%"
            stmt = stmt.where(
                or_(
                    AuditLog.actor.ilike(like),
                    AuditLog.action.ilike(like),
                    AuditLog.target.ilike(like),
                    AuditLog.resource.ilike(like),
                    AuditLog.resource_id.ilike(like),
                    AuditLog.detail.ilike(like),
                )
            )
        if resource and resource.lower() != "all":
            stmt = stmt.where(AuditLog.resource == resource)
        if actor:
            stmt = stmt.where(AuditLog.actor == actor)
        if outcome and outcome.lower() != "all":
            stmt = stmt.where(AuditLog.outcome == outcome)
        if start:
            stmt = stmt.where(AuditLog.created_at >= start)
        if end:
            stmt = stmt.where(AuditLog.created_at <= end)

        return list(db.scalars(stmt.limit(min(limit, 2000))))

    def resources(self, db: Session) -> list[str]:
        rows = db.execute(
            select(AuditLog.resource).where(AuditLog.resource != "").distinct()
        ).all()
        return sorted({r[0] for r in rows if r[0]})

    def to_csv(self, rows: list[AuditLog]) -> str:
        import csv
        import io

        buffer = io.StringIO()
        writer = csv.writer(buffer, lineterminator="\n")
        writer.writerow(
            ["auditId", "timestamp", "actor", "action", "resource", "resourceId",
             "outcome", "ipAddress", "detail"]
        )
        for row in rows:
            writer.writerow([
                row.event_id,
                row.created_at.isoformat() if row.created_at else "",
                row.actor,
                row.action,
                row.resource or (row.action or "").split(".")[0],
                row.resource_id or row.target,
                row.outcome,
                row.ip_address or "",
                row.detail,
            ])
        return buffer.getvalue()


# ======================================================================
# Administration dashboard
# ======================================================================
class AdministrationService:
    def dashboard(self, db: Session) -> dict:
        count = lambda model: db.scalar(select(func.count()).select_from(model)) or 0  # noqa: E731
        return {
            "users": count(User),
            "activeUsers": db.scalar(
                select(func.count()).select_from(User).where(User.is_active.is_(True))
            ) or 0,
            "organizations": count(Organization),
            "tenants": count(Tenant),
            "roles": count(Role),
            "apiKeys": db.scalar(
                select(func.count()).select_from(ApiKey).where(ApiKey.revoked.is_(False))
            ) or 0,
            "activeSessions": db.scalar(
                select(func.count()).select_from(UserSession).where(UserSession.active.is_(True))
            ) or 0,
            "auditEvents": count(AuditLog),
            "security": security_monitor.dashboard(db),
        }

    def statistics(self, db: Session) -> dict:
        """Counts across the whole platform, for the admin statistics endpoint."""
        count = lambda model: db.scalar(select(func.count()).select_from(model)) or 0  # noqa: E731
        since_24h = _now() - timedelta(hours=24)
        return {
            "users": count(User),
            "organizations": count(Organization),
            "tenants": count(Tenant),
            "roles": count(Role),
            "permissions": count(Permission),
            "apiKeys": count(ApiKey),
            "sessions": count(UserSession),
            "activeSessions": db.scalar(
                select(func.count()).select_from(UserSession).where(UserSession.active.is_(True))
            ) or 0,
            "auditEvents": count(AuditLog),
            "securityEvents": count(SecurityEvent),
            "openSecurityEvents": db.scalar(
                select(func.count())
                .select_from(SecurityEvent)
                .where(SecurityEvent.acknowledged.is_(False))
            ) or 0,
            "loginsLast24h": db.scalar(
                select(func.count())
                .select_from(LoginHistory)
                .where(LoginHistory.created_at >= since_24h)
            ) or 0,
            "agents": count(Agent),
            "workflows": count(Workflow),
            "settings": count(PlatformSetting),
        }

    def health(self, db: Session) -> dict:
        """Administration subsystem health, checked rather than asserted."""
        checks: list[dict] = []

        try:
            db.execute(select(func.count()).select_from(User))
            checks.append({"component": "database", "status": "ok", "detail": settings.DATABASE_URL.split("@")[-1]})
        except Exception as exc:  # noqa: BLE001 - report, never crash the probe
            checks.append({"component": "database", "status": "error", "detail": str(exc)[:200]})

        permissions = db.scalar(select(func.count()).select_from(Permission)) or 0
        checks.append({
            "component": "rbac",
            "status": "ok" if permissions else "degraded",
            "detail": f"{permissions} permission(s) in the catalogue",
        })

        config_count = db.scalar(select(func.count()).select_from(PlatformSetting)) or 0
        checks.append({
            "component": "configuration",
            "status": "ok" if config_count else "degraded",
            "detail": f"{config_count} setting(s) registered",
        })

        lic = license_service.current(db)
        checks.append({
            "component": "licence",
            "status": "ok" if lic else "degraded",
            "detail": f"{lic.edition} edition" if lic else "No active licence record",
        })

        checks.append({
            "component": "sso",
            "status": "ok" if settings.OIDC_ISSUER else "not-configured",
            "detail": settings.OIDC_ISSUER or "OIDC_ISSUER is not set",
        })

        overall = "ok"
        if any(c["status"] == "error" for c in checks):
            overall = "error"
        elif any(c["status"] == "degraded" for c in checks):
            overall = "degraded"

        return {"status": overall, "checks": checks, "checkedAt": _now().isoformat()}


# Singletons, matching how every other service in this codebase is exposed.
rbac_service = RbacService()
user_admin_service = UserAdminService()
tenant_service = TenantService()
session_service = SessionService()
security_monitor = SecurityMonitor()
config_service = ConfigService()
license_service = LicenseService()
api_key_service = ApiKeyService()
audit_service = AuditService()
administration_service = AdministrationService()
