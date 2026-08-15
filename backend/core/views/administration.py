"""Administration & Security Center endpoints (Sprint 6).

Every route here is admin-only. `IsAdmin` already lets a superuser through, so
the guard is uniform and there is no second authorisation path to keep in step.

The pre-existing `/admin/overview`, `/admin/users` and `/admin/api-keys` routes
in `platform.py` are untouched — the current console still calls them. These
add the Sprint 6 surface alongside.
"""

from datetime import UTC, datetime

from rest_framework import status
from rest_framework.response import Response

from app.schemas.admin import (
    AdminUserCreate,
    AdminUserOut,
    AdminUserUpdate,
    APIKeyCreateRequest,
    APIKeyOut,
    AssignRolesRequest,
    AuditLogOut,
    BulkUserRequest,
    LoginHistoryOut,
    PasswordResetRequest,
    PermissionOut,
    RoleCreate,
    RoleOut,
    RoleUpdate,
    SecurityEventOut,
    SettingUpdate,
    UserSessionOut,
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
from core.api import dump_many, parse
from core.db import ServiceView
from core.permissions import IsAdmin


class AdminView(ServiceView):
    """Every administration endpoint requires the administrator role."""

    permission_classes = [IsAdmin]

    @property
    def actor(self) -> str:
        return getattr(self.request.user, "full_name", "system")

    def client_ip(self) -> str:
        return client_ip(self.request)


def client_ip(request) -> str:
    """The caller's address, trusting a proxy header only for its first hop."""
    forwarded = request.META.get("HTTP_X_FORWARDED_FOR", "")
    if forwarded:
        return forwarded.split(",")[0].strip()[:64]
    return (request.META.get("REMOTE_ADDR") or "")[:64]


def _role_out(db, role) -> dict:
    counts = rbac_service.role_user_counts(db)
    return RoleOut(
        roleId=role.name,
        name=role.label,
        description=role.description or "",
        systemRole=role.system_role,
        isDefault=role.is_default,
        inheritsFrom=role.inherits_from,
        permissions=rbac_service.effective_permissions(db, role),
        userCount=counts.get(role.id, 0),
    ).model_dump(mode="json")


# ====================================================== Dashboard & health
class AdminDashboardView(AdminView):
    def get(self, request):
        return Response(administration_service.dashboard(self.db))


class AdminStatisticsView(AdminView):
    def get(self, request):
        return Response(administration_service.statistics(self.db))


class AdminHealthView(AdminView):
    def get(self, request):
        return Response(administration_service.health(self.db))


class SecurityDashboardView(AdminView):
    def get(self, request):
        return Response(security_monitor.dashboard(self.db))


# ==================================================================== Users
class AdminUserListView(AdminView):
    def get(self, request):
        users = [
            AdminUserOut.from_user(u).model_dump(mode="json")
            for u in _all_users(self.db)
        ]
        return Response({"users": users})

    def post(self, request):
        user = user_admin_service.create(self.db, parse(AdminUserCreate, request), self.actor)
        return Response(
            AdminUserOut.from_user(user).model_dump(mode="json"),
            status=status.HTTP_201_CREATED,
        )


class AdminUserDetailView(AdminView):
    def get(self, request, user_id):
        user = user_admin_service.get(self.db, user_id)
        return Response(AdminUserOut.from_user(user).model_dump(mode="json"))

    def put(self, request, user_id):
        user = user_admin_service.update(self.db, user_id, parse(AdminUserUpdate, request), self.actor)
        return Response(AdminUserOut.from_user(user).model_dump(mode="json"))

    # PATCH and PUT are the same partial update here: every field on
    # AdminUserUpdate is optional, and the frontend uses PUT.
    patch = put

    def delete(self, request, user_id):
        user_admin_service.delete(self.db, user_id, self.actor)
        return Response(status=status.HTTP_204_NO_CONTENT)


class AdminUserRolesView(AdminView):
    def post(self, request, user_id):
        payload = parse(AssignRolesRequest, request)
        user = rbac_service.assign_roles(self.db, user_id, payload.roleIds, self.actor)
        return Response(AdminUserOut.from_user(user).model_dump(mode="json"))


class AdminUserStatusView(AdminView):
    """Enable / disable / suspend, driven by the status in the body."""

    def post(self, request, user_id):
        new_status = (request.data or {}).get("status", "")
        if new_status not in {"Active", "Inactive", "Pending", "Suspended", "Locked"}:
            return Response(
                {"detail": "status must be one of Active, Inactive, Pending, Suspended, Locked"},
                status=status.HTTP_422_UNPROCESSABLE_ENTITY,
            )
        user = user_admin_service.set_status(self.db, user_id, new_status, self.actor)
        return Response(AdminUserOut.from_user(user).model_dump(mode="json"))


class AdminUserPasswordResetView(AdminView):
    def post(self, request, user_id):
        payload = parse(PasswordResetRequest, request)
        user, generated = user_admin_service.reset_password(
            self.db, user_id, payload.newPassword, self.actor
        )
        return Response(
            {
                "userId": str(user.id),
                "temporaryPassword": generated,
                "mustChangePassword": user.must_change_password,
            }
        )


class AdminUserBulkView(AdminView):
    def post(self, request):
        payload = parse(BulkUserRequest, request)
        affected, skipped, message = user_admin_service.bulk(self.db, payload, self.actor)
        return Response({"affected": affected, "skipped": skipped, "message": message})


def _all_users(db):
    from sqlalchemy import select

    from app.core.tenant import scoped
    from app.models.user import User

    return list(db.scalars(scoped(select(User).order_by(User.created_at), User)))


# ================================================== Organisations & tenants
class AdminOrganizationsView(AdminView):
    def get(self, request):
        return Response({"organizations": tenant_service.organizations(self.db)})


class AdminTenantsView(AdminView):
    def get(self, request):
        return Response({"tenants": tenant_service.tenants(self.db)})


# ===================================================================== RBAC
class AdminRolesView(AdminView):
    def get(self, request):
        roles = [_role_out(self.db, r) for r in rbac_service.roles(self.db)]
        return Response({"roles": roles})

    def post(self, request):
        role = rbac_service.create_role(self.db, parse(RoleCreate, request), self.actor)
        return Response(_role_out(self.db, role), status=status.HTTP_201_CREATED)


class AdminRoleDetailView(AdminView):
    def get(self, request, role_id):
        return Response(_role_out(self.db, rbac_service.get_role(self.db, role_id)))

    def put(self, request, role_id):
        role = rbac_service.update_role(self.db, role_id, parse(RoleUpdate, request), self.actor)
        return Response(_role_out(self.db, role))

    def delete(self, request, role_id):
        rbac_service.delete_role(self.db, role_id, self.actor)
        return Response(status=status.HTTP_204_NO_CONTENT)


class AdminRolePermissionsView(AdminView):
    """Replace a role's grants wholesale — the permission matrix saves as a set."""

    def post(self, request, role_id):
        permissions = (request.data or {}).get("permissions", [])
        role = rbac_service.update_role(
            self.db, role_id, RoleUpdate(permissions=list(permissions)), self.actor
        )
        return Response(_role_out(self.db, role))


class AdminPermissionsView(AdminView):
    def get(self, request):
        return Response(
            {"permissions": dump_many(PermissionOut, rbac_service.permissions(self.db))}
        )


# ================================================================ API keys
class AdminApiKeyListView(AdminView):
    def get(self, request):
        keys = [APIKeyOut.from_key(k).model_dump(mode="json") for k in api_key_service.keys(self.db)]
        return Response({"apiKeys": keys})

    def post(self, request):
        key, secret = api_key_service.create(
            self.db, parse(APIKeyCreateRequest, request), request.user
        )
        return Response(
            {"apiKey": APIKeyOut.from_key(key).model_dump(mode="json"), "secret": secret},
            status=status.HTTP_201_CREATED,
        )


class AdminApiKeyRotateView(AdminView):
    def post(self, request, api_key_id):
        key, secret = api_key_service.rotate(self.db, api_key_id, self.actor)
        return Response(
            {"apiKey": APIKeyOut.from_key(key).model_dump(mode="json"), "secret": secret}
        )


class AdminApiKeyRevokeView(AdminView):
    def post(self, request, api_key_id):
        key = api_key_service.revoke(self.db, api_key_id, self.actor)
        return Response(APIKeyOut.from_key(key).model_dump(mode="json"))


class AdminApiKeyExpiryView(AdminView):
    def put(self, request, api_key_id):
        days = (request.data or {}).get("expiresInDays")
        key = api_key_service.set_expiry(
            self.db, api_key_id, int(days) if days else None, self.actor
        )
        return Response(APIKeyOut.from_key(key).model_dump(mode="json"))


# ================================================================ Sessions
class AdminSessionsView(AdminView):
    def get(self, request):
        active_only = request.query_params.get("active") == "true"
        rows = session_service.list(self.db, active_only=active_only)
        sessions = [
            UserSessionOut(
                sessionId=record.session_id,
                userId=str(record.user_id) if record.user_id else "",
                userEmail=user.email if user else "",
                ipAddress=record.ip_address,
                device=record.device,
                browser=record.browser,
                location=record.location,
                active=record.active,
                createdAt=record.created_at,
                expiresAt=record.expires_at,
            ).model_dump(mode="json")
            for record, user in rows
        ]
        return Response({"sessions": sessions})


class AdminSessionTerminateView(AdminView):
    def post(self, request, session_id):
        record = session_service.terminate(self.db, session_id, self.actor)
        return Response({"sessionId": record.session_id, "active": record.active})


class AdminLoginHistoryView(AdminView):
    def get(self, request):
        limit = _int_param(request, "limit", 200)
        history = [
            LoginHistoryOut(
                loginId=row.login_id,
                userId=str(row.user_id) if row.user_id else "",
                email=row.email,
                timestamp=row.created_at,
                ipAddress=row.ip_address,
                location=row.location,
                success=row.success,
                reason=row.reason,
            ).model_dump(mode="json")
            for row in security_monitor.login_history(self.db, limit)
        ]
        return Response({"history": history})


# =================================================================== Audit
class AdminAuditView(AdminView):
    def get(self, request):
        rows = audit_service.query(
            self.db,
            search=request.query_params.get("q", ""),
            resource=request.query_params.get("resource", ""),
            actor=request.query_params.get("actor", ""),
            outcome=request.query_params.get("outcome", ""),
            start=_date_param(request, "start"),
            end=_date_param(request, "end"),
            limit=_int_param(request, "limit", 500),
        )
        return Response(
            {
                "auditLogs": [AuditLogOut.from_row(r).model_dump(mode="json") for r in rows],
                "resources": audit_service.resources(self.db),
            }
        )


class AdminAuditExportView(AdminView):
    """CSV export of the current filter selection."""

    def get(self, request):
        from django.http import HttpResponse

        rows = audit_service.query(
            self.db,
            search=request.query_params.get("q", ""),
            resource=request.query_params.get("resource", ""),
            actor=request.query_params.get("actor", ""),
            outcome=request.query_params.get("outcome", ""),
            start=_date_param(request, "start"),
            end=_date_param(request, "end"),
            limit=_int_param(request, "limit", 2000),
        )
        csv_body = audit_service.to_csv(rows)
        stamp = datetime.now(UTC).strftime("%Y%m%d-%H%M%S")
        response = HttpResponse(csv_body, content_type="text/csv")
        response["Content-Disposition"] = f'attachment; filename="audit-{stamp}.csv"'
        return response

    def finalize_response(self, request, response, *args, **kwargs):
        # A plain HttpResponse bypasses DRF's renderer negotiation, so this
        # deliberately skips `super()`. `dispatch` closes the session either way.
        self._close_db()
        return response


# ======================================================== Security events
class AdminSecurityEventsView(AdminView):
    def get(self, request):
        events = dump_many(SecurityEventOut, security_monitor.events(self.db))
        return Response({"events": events})


class AdminSecurityEventAcknowledgeView(AdminView):
    def put(self, request, event_id):
        event = security_monitor.acknowledge(self.db, event_id, self.actor)
        return Response(SecurityEventOut.model_validate(event, from_attributes=True).model_dump(mode="json"))

    # The Sprint 6 service calls PUT; POST is accepted so a client that uses
    # either verb works against the same route.
    post = put


class AdminSecurityEvaluateView(AdminView):
    """Force a re-scan instead of waiting for the next dashboard read."""

    def post(self, request):
        raised = security_monitor.evaluate(self.db)
        return Response({"evaluated": True, "openEvents": len(raised)})


# ================================================================ Settings
class AdminSettingsView(AdminView):
    def get(self, request):
        settings_out = [config_service.to_out(s) for s in config_service.settings(self.db)]
        return Response({"settings": settings_out})


class AdminSettingDetailView(AdminView):
    def put(self, request, key):
        payload = parse(SettingUpdate, request)
        setting = config_service.update(self.db, key, payload.value, self.actor)
        return Response(config_service.to_out(setting))


# =============================================================== Licensing
class AdminLicenseView(AdminView):
    def get(self, request):
        lic = license_service.current(self.db)
        if not lic:
            return Response(
                {"detail": "No licence record exists for this installation."},
                status=status.HTTP_404_NOT_FOUND,
            )
        return Response(license_service.to_out(self.db, lic))


# ---------------------------------------------------------------- helpers
def _int_param(request, name: str, fallback: int) -> int:
    try:
        return int(request.query_params.get(name, fallback))
    except (TypeError, ValueError):
        return fallback


def _date_param(request, name: str) -> datetime | None:
    raw = request.query_params.get(name)
    if not raw:
        return None
    try:
        parsed = datetime.fromisoformat(raw.replace("Z", "+00:00"))
    except ValueError:
        return None
    # Stored timestamps are naive UTC; compare like with like.
    return parsed.replace(tzinfo=None) if parsed.tzinfo else parsed
