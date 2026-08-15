"""Sprint 6 — Administration & Security Center.

Covers the parts where a mistake is expensive: that revocation actually
revokes, that a system role cannot be deleted out from under its holders, that
a stored secret never leaves the process, and that the audit trail records what
happened rather than what was requested.
"""

from datetime import UTC, datetime, timedelta

import pytest
from django.urls import Resolver404, resolve
from sqlalchemy import select

from app.core.errors import HTTPException
from app.core.security import hash_password
from app.db.seed_admin import seed_admin
from app.models.admin import (
    License,
    LoginHistory,
    Permission,
    PlatformSetting,
    SecurityEvent,
    UserSession,
)
from app.models.platform import ApiKey, AuditLog
from app.models.user import Organization, Role, User
from app.schemas.admin import (
    AdminUserCreate,
    AdminUserOut,
    AdminUserUpdate,
    APIKeyCreateRequest,
    APIKeyOut,
    BulkUserRequest,
    RoleCreate,
    RoleUpdate,
    join_name,
    split_name,
)
from app.services.administration import (
    administration_service,
    api_key_service,
    audit_service,
    config_service,
    license_service,
    rbac_service,
    security_monitor,
    session_service,
    tenant_service,
    user_admin_service,
)


def _now() -> datetime:
    return datetime.now(UTC).replace(tzinfo=None)


@pytest.fixture()
def admin_db(db):
    """A seeded administration environment: roles, permissions, settings, licence."""
    for name, label in [("admin", "Administrator"), ("operator", "Operator"), ("viewer", "Viewer")]:
        db.add(Role(name=name, label=label, description=f"{label} role"))
    db.add(Organization(name="Prime", slug="prime", plan="enterprise", is_active=True))
    db.commit()
    seed_admin(db)
    return db


@pytest.fixture()
def actor(admin_db):
    """A superuser to attribute administrative actions to.

    Belongs to the seeded organisation so tenant roll-ups count them — a user
    with no organisation is legitimately outside every tenant.
    """
    role = admin_db.scalar(select(Role).where(Role.name == "admin"))
    org = admin_db.scalar(select(Organization).where(Organization.slug == "prime"))
    user = User(
        email="root@example.com",
        full_name="Root Admin",
        hashed_password=hash_password("Sprint6Pass!"),
        is_superuser=True,
        is_active=True,
        status="Active",
        role_id=role.id,
        organization_id=org.id,
    )
    admin_db.add(user)
    admin_db.commit()
    admin_db.refresh(user)
    return user


# ====================================================================== Routes
class TestRoutes:
    @pytest.mark.parametrize(
        "path",
        [
            "/api/v1/admin/dashboard",
            "/api/v1/admin/statistics",
            "/api/v1/admin/health",
            "/api/v1/admin/security/dashboard",
            "/api/v1/admin/security/events",
            "/api/v1/admin/security/events/sec_1/acknowledge",
            "/api/v1/admin/security/evaluate",
            "/api/v1/admin/users",
            "/api/v1/admin/users/bulk",
            "/api/v1/admin/users/1",
            "/api/v1/admin/users/1/roles",
            "/api/v1/admin/users/1/status",
            "/api/v1/admin/users/1/reset-password",
            "/api/v1/admin/organizations",
            "/api/v1/admin/tenants",
            "/api/v1/admin/roles",
            "/api/v1/admin/roles/admin",
            "/api/v1/admin/roles/admin/permissions",
            "/api/v1/admin/permissions",
            "/api/v1/admin/api-keys",
            "/api/v1/admin/api-keys/key_1/rotate",
            "/api/v1/admin/api-keys/key_1/revoke",
            "/api/v1/admin/api-keys/key_1/expiry",
            "/api/v1/admin/sessions",
            "/api/v1/admin/sessions/ses_1/terminate",
            "/api/v1/admin/login-history",
            "/api/v1/admin/audit",
            "/api/v1/admin/audit/export",
            "/api/v1/admin/settings",
            "/api/v1/admin/settings/platform.name",
            "/api/v1/admin/license",
        ],
    )
    def test_route_resolves(self, path):
        try:
            resolve(path)
        except Resolver404:
            pytest.fail(f"{path} does not resolve")

    def test_literal_segments_win_over_captures(self):
        """`users/bulk` must not be swallowed by `users/<user_id>`."""
        assert resolve("/api/v1/admin/users/bulk").func.view_class.__name__ == "AdminUserBulkView"
        assert resolve("/api/v1/admin/users/7").func.view_class.__name__ == "AdminUserDetailView"
        assert (
            resolve("/api/v1/admin/audit/export").func.view_class.__name__
            == "AdminAuditExportView"
        )

    def test_every_admin_route_requires_the_admin_role(self):
        from core.permissions import IsAdmin

        for path in ["/api/v1/admin/dashboard", "/api/v1/admin/users", "/api/v1/admin/settings"]:
            view = resolve(path).func.view_class
            assert IsAdmin in view.permission_classes, f"{path} is not admin-guarded"


# ======================================================================= Seed
class TestSeed:
    def test_seeds_permissions_settings_licence_and_tenant(self, admin_db):
        assert admin_db.scalar(select(Permission).where(Permission.permission_id == "users:write"))
        assert admin_db.query(PlatformSetting).count() > 20
        assert admin_db.scalar(select(License))

    def test_admin_role_receives_every_permission(self, admin_db):
        role = admin_db.scalar(select(Role).where(Role.name == "admin"))
        total = admin_db.query(Permission).count()
        assert len(role.permissions) == total

    def test_built_in_roles_are_marked_as_system(self, admin_db):
        for name in ("admin", "operator", "viewer"):
            assert admin_db.scalar(select(Role).where(Role.name == name)).system_role

    def test_is_idempotent(self, admin_db):
        before = admin_db.query(Permission).count(), admin_db.query(PlatformSetting).count()
        seed_admin(admin_db)
        assert (admin_db.query(Permission).count(), admin_db.query(PlatformSetting).count()) == before

    def test_does_not_fabricate_activity(self, admin_db):
        """Seeding must not invent sessions, logins or security events."""
        assert admin_db.query(UserSession).count() == 0
        assert admin_db.query(LoginHistory).count() == 0
        assert admin_db.query(SecurityEvent).count() == 0

    def test_reseed_preserves_an_operator_edit(self, admin_db, actor):
        config_service.update(admin_db, "platform.support_email", "changed@example.com", "tester")
        seed_admin(admin_db)
        assert config_service.value(admin_db, "platform.support_email") == "changed@example.com"


# ====================================================================== Names
class TestNameSplitting:
    @pytest.mark.parametrize(
        ("full", "first", "last"),
        [
            ("Aarav Sharma", "Aarav", "Sharma"),
            ("Ana Maria de Souza", "Ana", "Maria de Souza"),
            ("Cher", "Cher", ""),
            ("", "", ""),
        ],
    )
    def test_round_trips(self, full, first, last):
        assert split_name(full) == (first, last)
        assert join_name(first, last) == full.strip()


# ======================================================================= RBAC
class TestRbac:
    def test_creates_a_role_with_grants(self, admin_db, actor):
        role = rbac_service.create_role(
            admin_db,
            RoleCreate(name="Audit Reader", description="d", permissions=["audit:read"]),
            actor.full_name,
        )
        assert role.name == "audit-reader"
        assert [p.permission_id for p in role.permissions] == ["audit:read"]
        assert not role.system_role

    def test_rejects_an_unknown_permission(self, admin_db, actor):
        with pytest.raises(HTTPException) as exc:
            rbac_service.create_role(
                admin_db,
                RoleCreate(name="Bad", permissions=["nope:nope"]),
                actor.full_name,
            )
        assert exc.value.status_code == 422

    def test_rejects_a_duplicate_name(self, admin_db, actor):
        rbac_service.create_role(admin_db, RoleCreate(name="Dup"), actor.full_name)
        with pytest.raises(HTTPException) as exc:
            rbac_service.create_role(admin_db, RoleCreate(name="Dup"), actor.full_name)
        assert exc.value.status_code == 409

    def test_refuses_self_inheritance(self, admin_db, actor):
        with pytest.raises(HTTPException):
            rbac_service.create_role(
                admin_db, RoleCreate(name="Loop", inheritsFrom="loop"), actor.full_name
            )

    def test_inherited_permissions_are_included(self, admin_db, actor):
        role = rbac_service.create_role(
            admin_db,
            RoleCreate(name="Viewer Plus", permissions=["audit:read"], inheritsFrom="viewer"),
            actor.full_name,
        )
        effective = rbac_service.effective_permissions(admin_db, role)
        assert "audit:read" in effective
        assert "agents:read" in effective, "did not inherit the viewer grants"

    def test_a_system_role_cannot_be_deleted(self, admin_db, actor):
        with pytest.raises(HTTPException) as exc:
            rbac_service.delete_role(admin_db, "admin", actor.full_name)
        assert exc.value.status_code == 409

    def test_a_role_with_holders_cannot_be_deleted(self, admin_db, actor):
        rbac_service.create_role(admin_db, RoleCreate(name="Temp"), actor.full_name)
        user = user_admin_service.create(
            admin_db,
            AdminUserCreate(firstName="A", lastName="B", email="a@example.com",
                            password="Sprint6Pass!", roleIds=["temp"]),
            actor.full_name,
        )
        assert user.role_names == ["temp"]
        with pytest.raises(HTTPException) as exc:
            rbac_service.delete_role(admin_db, "temp", actor.full_name)
        assert exc.value.status_code == 409

    def test_administrator_grants_cannot_be_reduced(self, admin_db, actor):
        with pytest.raises(HTTPException) as exc:
            rbac_service.update_role(
                admin_db, "admin", RoleUpdate(permissions=["audit:read"]), actor.full_name
            )
        assert exc.value.status_code == 409

    def test_assigning_roles_keeps_the_primary_fk_in_step(self, admin_db, actor):
        user = user_admin_service.create(
            admin_db,
            AdminUserCreate(firstName="Multi", lastName="Role", email="m@example.com",
                            password="Sprint6Pass!"),
            actor.full_name,
        )
        rbac_service.assign_roles(admin_db, str(user.id), ["operator", "viewer"], actor.full_name)
        admin_db.refresh(user)
        # `role_name` — which every permission check reads — must follow the
        # first assigned role, not stay on whatever it was before.
        assert user.role_name == "operator"
        assert set(user.role_names) == {"operator", "viewer"}

    def test_a_superuser_cannot_lose_the_admin_role(self, admin_db, actor):
        with pytest.raises(HTTPException) as exc:
            rbac_service.assign_roles(admin_db, str(actor.id), ["viewer"], actor.full_name)
        assert exc.value.status_code == 409

    def test_only_one_role_is_default(self, admin_db, actor):
        rbac_service.create_role(admin_db, RoleCreate(name="New Default", isDefault=True), actor.full_name)
        defaults = [r.name for r in rbac_service.roles(admin_db) if r.is_default]
        assert defaults == ["new-default"]


# ====================================================================== Users
class TestUserLifecycle:
    def test_creates_an_active_user_with_a_password(self, admin_db, actor):
        user = user_admin_service.create(
            admin_db,
            AdminUserCreate(firstName="Nita", lastName="Rao", email="Nita@Example.com",
                            password="Sprint6Pass!", roleIds=["operator"],
                            organizationId="prime", status="Active"),
            actor.full_name,
        )
        assert user.email == "nita@example.com", "email was not normalised"
        assert user.full_name == "Nita Rao"
        assert user.is_active and user.status == "Active"
        assert not user.must_change_password

    def test_an_invite_has_no_usable_password(self, admin_db, actor):
        user = user_admin_service.create(
            admin_db,
            AdminUserCreate(firstName="Invited", email="inv@example.com"),
            actor.full_name,
        )
        assert user.status == "Pending"
        assert not user.is_active
        assert user.must_change_password

    def test_rejects_a_duplicate_email(self, admin_db, actor):
        spec = AdminUserCreate(firstName="A", email="dup@example.com", password="Sprint6Pass!")
        user_admin_service.create(admin_db, spec, actor.full_name)
        with pytest.raises(HTTPException) as exc:
            user_admin_service.create(admin_db, spec, actor.full_name)
        assert exc.value.status_code == 409

    def test_accepts_the_pre_sprint6_payload(self):
        """The older `fullName` + `role` shape still validates."""
        parsed = AdminUserCreate.model_validate(
            {"fullName": "Old Client", "email": "old@example.com",
             "password": "Sprint6Pass!", "role": "operator"}
        )
        assert (parsed.firstName, parsed.lastName) == ("Old", "Client")
        assert parsed.roleIds == ["operator"]
        assert parsed.status == "Active"

    def test_status_and_is_active_never_diverge(self, admin_db, actor):
        user = user_admin_service.create(
            admin_db,
            AdminUserCreate(firstName="S", email="s@example.com", password="Sprint6Pass!",
                            status="Active"),
            actor.full_name,
        )
        for new_status, expected in [
            ("Suspended", False), ("Inactive", False), ("Locked", False), ("Active", True),
        ]:
            user_admin_service.set_status(admin_db, str(user.id), new_status, actor.full_name)
            admin_db.refresh(user)
            assert user.is_active is expected, f"{new_status} left is_active={user.is_active}"

    def test_suspending_a_user_ends_their_sessions(self, admin_db, actor):
        user = user_admin_service.create(
            admin_db,
            AdminUserCreate(firstName="T", email="t@example.com", password="Sprint6Pass!",
                            status="Active"),
            actor.full_name,
        )
        session_service.start(admin_db, user, ip="1.2.3.4", user_agent="Mozilla/5.0 Chrome")
        user_admin_service.set_status(admin_db, str(user.id), "Suspended", actor.full_name)
        live = admin_db.query(UserSession).filter_by(user_id=user.id, active=True).count()
        assert live == 0, "a suspended user kept a live session"

    def test_a_superuser_cannot_be_suspended_or_deleted(self, admin_db, actor):
        with pytest.raises(HTTPException):
            user_admin_service.set_status(admin_db, str(actor.id), "Suspended", actor.full_name)
        with pytest.raises(HTTPException):
            user_admin_service.delete(admin_db, str(actor.id), actor.full_name)

    def test_password_reset_generates_a_secret_and_ends_sessions(self, admin_db, actor):
        user = user_admin_service.create(
            admin_db,
            AdminUserCreate(firstName="R", email="r@example.com", password="Sprint6Pass!",
                            status="Active"),
            actor.full_name,
        )
        original_hash = user.hashed_password
        session_service.start(admin_db, user, ip="", user_agent="")
        _, generated = user_admin_service.reset_password(admin_db, str(user.id), None, actor.full_name)

        admin_db.refresh(user)
        assert generated and len(generated) > 8
        assert user.hashed_password != original_hash
        assert user.must_change_password
        assert admin_db.query(UserSession).filter_by(user_id=user.id, active=True).count() == 0

    def test_reset_unlocks_a_locked_account(self, admin_db, actor):
        user = user_admin_service.create(
            admin_db,
            AdminUserCreate(firstName="L", email="l@example.com", password="Sprint6Pass!"),
            actor.full_name,
        )
        user_admin_service.set_status(admin_db, str(user.id), "Locked", actor.full_name)
        user_admin_service.reset_password(admin_db, str(user.id), "BrandNewPass1!", actor.full_name)
        admin_db.refresh(user)
        assert user.status == "Active" and user.is_active

    def test_bulk_skips_superusers_rather_than_failing(self, admin_db, actor):
        ordinary = user_admin_service.create(
            admin_db,
            AdminUserCreate(firstName="O", email="o@example.com", password="Sprint6Pass!",
                            status="Active"),
            actor.full_name,
        )
        affected, skipped, _ = user_admin_service.bulk(
            admin_db,
            BulkUserRequest(userIds=[str(ordinary.id), str(actor.id)], action="disable"),
            actor.full_name,
        )
        assert affected == 1
        assert skipped == [actor.email]
        admin_db.refresh(actor)
        assert actor.is_active

    def test_serialises_to_the_sprint6_contract(self, admin_db, actor):
        user = user_admin_service.create(
            admin_db,
            AdminUserCreate(firstName="Con", lastName="Tract", email="c@example.com",
                            password="Sprint6Pass!", roleIds=["viewer"],
                            organizationId="prime", status="Active"),
            actor.full_name,
        )
        payload = AdminUserOut.from_user(user).model_dump(mode="json")
        assert set(payload) >= {
            "userId", "firstName", "lastName", "email", "organizationId",
            "roleIds", "status", "createdAt", "updatedAt",
        }
        assert payload["firstName"] == "Con" and payload["lastName"] == "Tract"
        assert payload["organizationId"] == "prime"
        assert payload["roleIds"] == ["viewer"]

    def test_licence_ceiling_is_enforced(self, admin_db, actor):
        lic = license_service.current(admin_db)
        lic.max_users = admin_db.query(User).count()
        admin_db.commit()
        with pytest.raises(HTTPException) as exc:
            user_admin_service.create(
                admin_db,
                AdminUserCreate(firstName="Over", email="over@example.com",
                                password="Sprint6Pass!"),
                actor.full_name,
            )
        assert exc.value.status_code == 409


# =================================================================== API keys
class TestApiKeys:
    def test_create_returns_the_secret_once_and_stores_only_a_hash(self, admin_db, actor):
        key, secret = api_key_service.create(
            admin_db, APIKeyCreateRequest(name="ci", scopes=["read"], expiresInDays=30), actor
        )
        assert secret.startswith("pa_")
        assert key.key_hash != secret
        assert secret not in key.key_hash
        assert key.prefix == secret[:11]
        assert APIKeyOut.from_key(key).active

    def test_rotation_replaces_the_secret(self, admin_db, actor):
        key, first = api_key_service.create(admin_db, APIKeyCreateRequest(name="rot"), actor)
        old_hash = key.key_hash
        _, second = api_key_service.rotate(admin_db, key.key_id, actor.full_name)
        assert second != first
        assert key.key_hash != old_hash
        assert key.rotated_at is not None

    def test_a_revoked_key_cannot_be_rotated(self, admin_db, actor):
        key, _ = api_key_service.create(admin_db, APIKeyCreateRequest(name="rev"), actor)
        api_key_service.revoke(admin_db, key.key_id, actor.full_name)
        with pytest.raises(HTTPException) as exc:
            api_key_service.rotate(admin_db, key.key_id, actor.full_name)
        assert exc.value.status_code == 409

    def test_active_is_derived_from_revocation_and_expiry(self, admin_db, actor):
        key, _ = api_key_service.create(admin_db, APIKeyCreateRequest(name="exp"), actor)
        assert APIKeyOut.from_key(key).active

        key.expires_at = _now() - timedelta(days=1)
        admin_db.commit()
        assert not APIKeyOut.from_key(key).active, "an elapsed key still reported active"

        key.expires_at = _now() + timedelta(days=1)
        key.revoked = True
        admin_db.commit()
        assert not APIKeyOut.from_key(key).active

    def test_verification_accepts_a_live_key_and_counts_the_call(self, admin_db, actor):
        from app.services.platform_service import admin_service

        key, secret = api_key_service.create(admin_db, APIKeyCreateRequest(name="live"), actor)

        assert admin_service.verify_api_key(admin_db, secret) is not None
        admin_db.refresh(key)
        assert key.usage_count == 1, "usage was not recorded"
        assert key.last_used_at is not None

        admin_service.verify_api_key(admin_db, secret)
        admin_db.refresh(key)
        assert key.usage_count == 2

    def test_verification_refuses_a_wrong_secret_sharing_the_prefix(self, admin_db, actor):
        """The prefix is an index, not a credential."""
        from app.services.platform_service import admin_service

        key, secret = api_key_service.create(admin_db, APIKeyCreateRequest(name="pfx"), actor)
        forged = f"{key.prefix}{'x' * 30}"
        assert admin_service.verify_api_key(admin_db, forged) is None

    def test_verification_enforces_expiry_and_revocation(self, admin_db, actor):
        from app.services.platform_service import admin_service

        key, secret = api_key_service.create(admin_db, APIKeyCreateRequest(name="gate"), actor)

        key.expires_at = _now() - timedelta(seconds=1)
        admin_db.commit()
        assert admin_service.verify_api_key(admin_db, secret) is None, "an expired key was accepted"

        key.expires_at = _now() + timedelta(days=1)
        admin_db.commit()
        assert admin_service.verify_api_key(admin_db, secret) is not None

        api_key_service.revoke(admin_db, key.key_id, actor.full_name)
        assert admin_service.verify_api_key(admin_db, secret) is None, "a revoked key was accepted"

    def test_rotation_invalidates_the_previous_secret(self, admin_db, actor):
        from app.services.platform_service import admin_service

        key, first = api_key_service.create(admin_db, APIKeyCreateRequest(name="rot2"), actor)
        _, second = api_key_service.rotate(admin_db, key.key_id, actor.full_name)

        assert admin_service.verify_api_key(admin_db, first) is None, "the old secret still works"
        assert admin_service.verify_api_key(admin_db, second) is not None

    def test_expiring_keys_raise_a_security_event(self, admin_db, actor):
        key, _ = api_key_service.create(admin_db, APIKeyCreateRequest(name="soon"), actor)
        key.expires_at = _now() + timedelta(days=3)
        admin_db.commit()

        security_monitor.evaluate(admin_db)
        events = admin_db.query(SecurityEvent).filter_by(fingerprint=f"key-expiring:{key.key_id}").all()
        assert len(events) == 1

        # Re-evaluating must refresh the event, not stack a second one.
        security_monitor.evaluate(admin_db)
        assert admin_db.query(SecurityEvent).filter_by(
            fingerprint=f"key-expiring:{key.key_id}"
        ).count() == 1


# =================================================================== Sessions
class TestSessions:
    def test_parses_the_user_agent(self, admin_db, actor):
        record = session_service.start(
            admin_db, actor, ip="10.0.0.1",
            user_agent="Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/120 Safari/537.36",
        )
        assert record.device == "Windows"
        assert record.browser == "Chrome"
        # No geo-IP provider is wired in, so location must stay unset rather
        # than being invented from the address.
        assert record.location is None

    def test_edge_is_not_reported_as_chrome(self, admin_db, actor):
        record = session_service.start(
            admin_db, actor, ip="", user_agent="Mozilla/5.0 Chrome/120 Safari/537.36 Edg/120"
        )
        assert record.browser == "Edge"

    def test_an_unknown_agent_is_not_guessed(self, admin_db, actor):
        record = session_service.start(admin_db, actor, ip="", user_agent="")
        assert record.device == "Unknown device"
        assert record.browser == "Unknown browser"

    def test_termination_invalidates_the_session(self, admin_db, actor):
        record = session_service.start(admin_db, actor, ip="", user_agent="")
        assert session_service.is_valid(admin_db, record.session_id)

        session_service.terminate(admin_db, record.session_id, actor.full_name)
        assert not session_service.is_valid(admin_db, record.session_id)
        assert record.ended_by == actor.full_name

    def test_an_elapsed_session_is_closed_and_reported_inactive(self, admin_db, actor):
        record = session_service.start(admin_db, actor, ip="", user_agent="")
        record.expires_at = _now() - timedelta(minutes=1)
        admin_db.commit()

        assert session_service.expire_elapsed(admin_db) == 1
        admin_db.refresh(record)
        assert not record.active
        assert record.ended_by == "system:expired"

    def test_terminating_an_unknown_session_is_a_404(self, admin_db, actor):
        with pytest.raises(HTTPException) as exc:
            session_service.terminate(admin_db, "ses_missing", actor.full_name)
        assert exc.value.status_code == 404


# ========================================================== Security monitor
class TestSecurityMonitor:
    def test_records_both_outcomes(self, admin_db, actor):
        security_monitor.record_login(
            admin_db, email=actor.email, success=True, ip="1.1.1.1", user_agent="x", user_id=actor.id
        )
        security_monitor.record_login(
            admin_db, email="ghost@example.com", success=False, ip="1.1.1.1",
            user_agent="x", reason="Incorrect email or password",
        )
        rows = security_monitor.login_history(admin_db)
        assert len(rows) == 2
        # An attempt against an address that does not exist must still be kept.
        assert any(r.email == "ghost@example.com" and not r.success for r in rows)

    def test_repeated_failures_lock_the_account_and_raise_an_event(self, admin_db, actor):
        victim = user_admin_service.create(
            admin_db,
            AdminUserCreate(firstName="V", email="v@example.com", password="Sprint6Pass!",
                            status="Active"),
            actor.full_name,
        )
        for _ in range(5):
            security_monitor.record_login(
                admin_db, email=victim.email, success=False, ip="9.9.9.9",
                user_agent="x", user_id=victim.id, reason="Incorrect email or password",
            )
        admin_db.refresh(victim)
        assert victim.status == "Locked"
        assert not victim.is_active
        assert admin_db.query(SecurityEvent).filter_by(
            fingerprint=f"failed-logins:{victim.email}"
        ).count() == 1

    def test_a_superuser_is_not_locked_out(self, admin_db, actor):
        for _ in range(6):
            security_monitor.record_login(
                admin_db, email=actor.email, success=False, ip="9.9.9.9",
                user_agent="x", user_id=actor.id, reason="bad",
            )
        admin_db.refresh(actor)
        assert actor.is_active, "the superuser locked themselves out"

    def test_acknowledging_records_who_and_when(self, admin_db, actor):
        event = security_monitor.raise_event(
            admin_db, severity="High", category="System", title="t", description="d",
            fingerprint="fp-1",
        )
        security_monitor.acknowledge(admin_db, event.event_id, actor.full_name)
        admin_db.refresh(event)
        assert event.acknowledged
        assert event.acknowledged_by == actor.full_name
        assert event.acknowledged_at is not None

    def test_dashboard_reports_real_counts(self, admin_db, actor):
        session_service.start(admin_db, actor, ip="", user_agent="")
        security_monitor.record_login(
            admin_db, email="x@example.com", success=False, ip="", user_agent="", reason="bad"
        )
        data = security_monitor.dashboard(admin_db)

        assert data["activeSessions"] == 1
        assert data["failedLogins24h"] == 1
        assert data["activeUsers"] == admin_db.query(User).filter_by(is_active=True).count()
        # MFA is not integrated; the dashboard must say so rather than guess.
        assert data["mfaEnabled"] is False
        assert data["mfaEnrolledUsers"] == 0
        assert any(r["id"] == "mfa" and r["assessed"] is False for r in data["recommendations"])

    def test_compliance_marks_unverifiable_controls_as_not_assessed(self, admin_db):
        indicators = {c["control"]: c["status"] for c in security_monitor.dashboard(admin_db)["compliance"]}
        assert indicators["Multi-factor authentication (SOC 2 CC6.1)"] == "Not assessed"
        assert indicators["Encryption in transit (ISO 27001 A.13.1)"] == "Not assessed"


# =================================================================== Settings
class TestSettings:
    def test_a_secret_is_never_returned(self, admin_db, actor):
        setting = config_service.get(admin_db, "llm.anthropic_api_key")
        setting.value = "sk-ant-super-secret-value"
        admin_db.commit()

        payload = config_service.to_out(setting)
        assert payload["value"] == config_service.MASK
        assert "super-secret" not in str(payload)

    def test_writing_the_mask_back_leaves_the_secret_alone(self, admin_db, actor):
        setting = config_service.get(admin_db, "llm.openai_api_key")
        setting.value = "sk-real-key"
        admin_db.commit()

        config_service.update(admin_db, "llm.openai_api_key", config_service.MASK, actor.full_name)
        admin_db.refresh(setting)
        assert setting.value == "sk-real-key", "the mask overwrote the stored secret"

    def test_a_read_only_setting_is_refused(self, admin_db, actor):
        with pytest.raises(HTTPException) as exc:
            config_service.update(admin_db, "platform.version", "9.9.9", actor.full_name)
        assert exc.value.status_code == 409

    @pytest.mark.parametrize(
        ("key", "value"),
        [("features.marketplace", "yes"), ("storage.max_upload_mb", "big")],
    )
    def test_type_validation(self, admin_db, actor, key, value):
        with pytest.raises(HTTPException) as exc:
            config_service.update(admin_db, key, value, actor.full_name)
        assert exc.value.status_code == 422

    def test_unknown_key_is_a_404(self, admin_db, actor):
        with pytest.raises(HTTPException) as exc:
            config_service.update(admin_db, "no.such.key", "x", actor.full_name)
        assert exc.value.status_code == 404

    def test_an_update_is_audited_without_leaking_the_secret(self, admin_db, actor):
        config_service.update(admin_db, "llm.anthropic_api_key", "sk-brand-new", actor.full_name)
        entry = admin_db.scalar(
            select(AuditLog).where(AuditLog.action == "setting.update").order_by(AuditLog.id.desc())
        )
        assert entry is not None
        assert "sk-brand-new" not in entry.detail


# ====================================================================== Audit
class TestAudit:
    def test_actions_are_recorded_with_a_resource(self, admin_db, actor):
        user_admin_service.create(
            admin_db,
            AdminUserCreate(firstName="Aud", email="aud@example.com", password="Sprint6Pass!"),
            actor.full_name,
        )
        entry = admin_db.scalar(
            select(AuditLog).where(AuditLog.action == "user.create").order_by(AuditLog.id.desc())
        )
        assert entry.resource == "user"
        assert entry.resource_id
        assert entry.actor == actor.full_name

    def test_historical_rows_are_backfilled_so_the_filter_is_usable(self, admin_db):
        """A pre-Sprint-6 row has no resource, which would empty the dropdown."""
        admin_db.add(
            AuditLog(
                event_id="evt_old", actor="someone", action="workflow.execute",
                target="wf_7", outcome="success", detail="", meta={},
                resource="", resource_id="", created_at=_now(),
            )
        )
        admin_db.commit()
        assert "workflow" not in audit_service.resources(admin_db)

        seed_admin(admin_db)

        assert "workflow" in audit_service.resources(admin_db), "filter options stayed empty"
        # And filtering by it now actually returns the row.
        assert audit_service.query(admin_db, resource="workflow")

    def test_backfill_leaves_already_populated_rows_alone(self, admin_db, actor):
        api_key_service.create(admin_db, APIKeyCreateRequest(name="fresh"), actor)
        before = {
            r.event_id: (r.resource, r.resource_id) for r in audit_service.query(admin_db)
        }
        seed_admin(admin_db)
        after = {r.event_id: (r.resource, r.resource_id) for r in audit_service.query(admin_db)}
        assert before == after

    def test_a_legacy_row_still_renders(self, admin_db):
        """Rows predating the resource split only carry `target`."""
        from app.schemas.admin import AuditLogOut

        row = AuditLog(
            event_id="evt_legacy", actor="someone", action="workflow.execute",
            target="wf_42", outcome="success", detail="ran it", meta={},
            resource="", resource_id="", created_at=_now(),
        )
        admin_db.add(row)
        admin_db.commit()

        payload = AuditLogOut.from_row(row)
        assert payload.resource == "workflow", "resource was not derived from the action"
        assert payload.resourceId == "wf_42"

    def test_filtering_and_search(self, admin_db, actor):
        user_admin_service.create(
            admin_db,
            AdminUserCreate(firstName="F", email="f@example.com", password="Sprint6Pass!"),
            actor.full_name,
        )
        api_key_service.create(admin_db, APIKeyCreateRequest(name="filter-key"), actor)

        assert all(r.resource == "user" for r in audit_service.query(admin_db, resource="user"))
        assert audit_service.query(admin_db, search="filter-key")
        assert "user" in audit_service.resources(admin_db)

    def test_time_range_selection(self, admin_db, actor):
        api_key_service.create(admin_db, APIKeyCreateRequest(name="ranged"), actor)
        assert audit_service.query(admin_db, start=_now() - timedelta(hours=1))
        assert audit_service.query(admin_db, start=_now() + timedelta(hours=1)) == []

    def test_csv_export_has_a_header_and_a_row_per_entry(self, admin_db, actor):
        api_key_service.create(admin_db, APIKeyCreateRequest(name="csv-key"), actor)
        rows = audit_service.query(admin_db)
        csv_body = audit_service.to_csv(rows)

        lines = csv_body.strip().splitlines()
        assert lines[0].startswith("auditId,timestamp,actor,action,resource,resourceId")
        assert len(lines) == len(rows) + 1


# ============================================================ Tenants & dash
class TestTenantsAndDashboard:
    def test_organisations_are_adopted_into_the_default_tenant(self, admin_db):
        orgs = tenant_service.organizations(admin_db)
        assert orgs and all(o["tenantId"] for o in orgs)

    def test_tenant_counts_come_from_real_rows(self, admin_db, actor):
        tenants = tenant_service.tenants(admin_db)
        assert len(tenants) == 1
        assert tenants[0]["userCount"] == admin_db.query(User).count()
        assert tenants[0]["storageUsedGB"] >= 0

    def test_dashboard_matches_the_database(self, admin_db, actor):
        data = administration_service.dashboard(admin_db)
        assert data["users"] == admin_db.query(User).count()
        assert data["roles"] == admin_db.query(Role).count()
        assert data["organizations"] == admin_db.query(Organization).count()
        assert "security" in data

    def test_statistics_and_health(self, admin_db):
        stats = administration_service.statistics(admin_db)
        assert stats["permissions"] == admin_db.query(Permission).count()

        health = administration_service.health(admin_db)
        assert health["status"] in {"ok", "degraded", "error"}
        components = {c["component"] for c in health["checks"]}
        assert {"database", "rbac", "configuration", "licence", "sso"} <= components

    def test_licence_reports_live_consumption(self, admin_db, actor):
        lic = license_service.current(admin_db)
        payload = license_service.to_out(admin_db, lic)
        assert payload["usedUsers"] == admin_db.query(User).count()
        assert payload["maxUsers"] == lic.max_users
