"""Marketplace, Administration, Settings and MCP. Ported from `app/api/v1/platform.py`."""

from rest_framework import status
from rest_framework.response import Response

from app.core.security import hash_password, verify_password
from app.schemas.auth import UserOut
from app.schemas.platform import (
    AdminUserOut,
    ApiKeyOut,
    ListingOut,
    MCPCallRequest,
    MCPServerCreate,
    OrgOut,
    PasswordChange,
    ProfileUpdate,
    PublishRequest,
    RoleOut,
)
from app.services.mcp_service import mcp_service
from app.services.platform_service import admin_service, marketplace_service, record_audit
from core.api import dump, dump_many, parse
from core.db import ServiceView
from core.permissions import IsAdmin


def _user_out(user) -> dict:
    payload = AdminUserOut.model_validate(user)
    payload.organizationName = user.organization.name if user.organization else None
    return payload.model_dump(mode="json")


# ------------------------------------------------------------ Marketplace
class MarketplaceListView(ServiceView):
    def get(self, request):
        items = marketplace_service.list_listings(
            self.db, request.query_params.get("kind"), request.query_params.get("q")
        )
        return Response(
            {
                "listings": dump_many(ListingOut, items),
                "counts": marketplace_service.counts(self.db),
            }
        )


class MarketplaceInstallView(ServiceView):
    def post(self, request, listing_id):
        result = marketplace_service.install(self.db, listing_id, request.user.full_name)
        return Response(result)


class MarketplacePublishView(ServiceView):
    def post(self, request):
        payload = parse(PublishRequest, request)
        listing = marketplace_service.publish(
            self.db,
            payload.kind,
            payload.sourceId,
            payload.summary,
            request.user.full_name,
        )
        return Response(dump(ListingOut, listing), status=status.HTTP_201_CREATED)


# --------------------------------------------------------- Administration
class AdminOverviewView(ServiceView):
    permission_classes = [IsAdmin]

    def get(self, request):
        return Response(
            {
                "users": [_user_out(u) for u in admin_service.users(self.db)],
                "roles": [RoleOut(**r).model_dump(mode="json") for r in admin_service.roles(self.db)],
                "organizations": dump_many(OrgOut, admin_service.organizations(self.db)),
                "apiKeys": dump_many(ApiKeyOut, admin_service.api_keys(self.db)),
                "stats": admin_service.stats(self.db),
            }
        )


# User, audit and API-key management moved to `core.views.administration` in
# Sprint 6, which serves the same `/admin/*` paths with the fuller contract
# (multi-role assignment, key rotation and expiry, audit filtering and export).
# `AdminOverviewView` above stays: it is the legacy aggregate response, still
# routed, and cheap to keep for any caller outside this repository.


# -------------------------------------------------------------- Settings
class SettingsProfileView(ServiceView):
    def patch(self, request):
        payload = parse(ProfileUpdate, request)
        # request.user is detached from the auth session; re-attach to this one.
        user = self.db.merge(request.user)
        user.full_name = payload.fullName
        user.job_title = payload.jobTitle or None
        self.db.commit()
        self.db.refresh(user)
        record_audit(self.db, actor=user.full_name, action="profile.update", target=user.email)
        return Response(dump(UserOut, user))


class SettingsPasswordView(ServiceView):
    def post(self, request):
        payload = parse(PasswordChange, request)
        user = self.db.merge(request.user)

        if not verify_password(payload.currentPassword, user.hashed_password):
            record_audit(
                self.db,
                actor=user.full_name,
                action="password.change",
                target=user.email,
                outcome="denied",
                detail="Current password did not match",
            )
            return Response(
                {"success": False, "message": "Your current password is incorrect."}
            )

        user.hashed_password = hash_password(payload.newPassword)
        self.db.commit()
        record_audit(self.db, actor=user.full_name, action="password.change", target=user.email)
        return Response({"success": True, "message": "Password updated."})


# ===================================================== MCP servers
class McpServerListView(ServiceView):
    def get(self, request):
        servers = [mcp_service.to_out(s) for s in mcp_service.list_servers(self.db)]
        return Response({"servers": servers})

    def post(self, request):
        server = mcp_service.create(
            self.db, parse(MCPServerCreate, request), created_by=request.user.full_name
        )
        return Response(mcp_service.to_out(server), status=status.HTTP_201_CREATED)


class McpServerDetailView(ServiceView):
    def get(self, request, server_id):
        return Response(mcp_service.to_out(mcp_service.get(self.db, server_id)))

    def put(self, request, server_id):
        server = mcp_service.update(self.db, server_id, parse(MCPServerCreate, request))
        return Response(mcp_service.to_out(server))

    def delete(self, request, server_id):
        mcp_service.delete(self.db, server_id)
        return Response(status=status.HTTP_204_NO_CONTENT)


class McpDiscoverView(ServiceView):
    def post(self, request, server_id):
        return Response(mcp_service.discover(self.db, server_id))


class McpHealthView(ServiceView):
    def get(self, request, server_id):
        return Response(mcp_service.health(self.db, server_id))


class McpCallView(ServiceView):
    def post(self, request, server_id):
        payload = parse(MCPCallRequest, request)
        return Response(
            mcp_service.call_tool(self.db, server_id, payload.tool, payload.arguments)
        )
