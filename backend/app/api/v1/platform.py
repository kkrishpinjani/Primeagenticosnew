"""Marketplace, Administration and Settings endpoints."""

from fastapi import APIRouter, Depends, Query, status

from app.core.deps import CurrentUser, DbSession, require_roles
from app.core.security import hash_password, verify_password
from app.schemas.platform import (
    AdminOverview,
    AdminUserOut,
    ApiKeyCreate,
    ApiKeyCreated,
    ApiKeyOut,
    AuditOut,
    InstallResponse,
    ListingListResponse,
    ListingOut,
    MCPCallRequest,
    MCPServerCreate,
    MCPServerListResponse,
    MCPServerOut,
    OrgOut,
    PasswordChange,
    ProfileUpdate,
    PublishRequest,
    RoleOut,
    UserCreate,
    UserUpdate,
)
from app.schemas.auth import UserOut
from app.services.mcp_service import mcp_service
from app.services.platform_service import admin_service, marketplace_service, record_audit

router = APIRouter(tags=["Platform"])

# MCP has its own prefix and tag; it is registered alongside this router.
mcp_router = APIRouter(prefix="/mcp/servers", tags=["MCP"])

AdminOnly = Depends(require_roles("admin"))


def _user_out(user) -> AdminUserOut:
    payload = AdminUserOut.model_validate(user)
    payload.organizationName = user.organization.name if user.organization else None
    return payload


# ------------------------------------------------------------ Marketplace
@router.get("/marketplace", response_model=ListingListResponse, summary="Browse listings")
def listings(
    db: DbSession,
    user: CurrentUser,
    kind: str | None = Query(default=None),
    q: str | None = Query(default=None),
) -> ListingListResponse:
    return ListingListResponse(
        listings=[
            ListingOut.model_validate(item)
            for item in marketplace_service.list_listings(db, kind, q)
        ],
        counts=marketplace_service.counts(db),
    )


@router.post("/marketplace/{listing_id}/install", response_model=InstallResponse,
             summary="Install a listing as a real asset")
def install(listing_id: str, db: DbSession, user: CurrentUser) -> InstallResponse:
    return InstallResponse(**marketplace_service.install(db, listing_id, user.full_name))


@router.post("/marketplace/publish", response_model=ListingOut,
             status_code=status.HTTP_201_CREATED, summary="Publish an asset")
def publish(payload: PublishRequest, db: DbSession, user: CurrentUser) -> ListingOut:
    return ListingOut.model_validate(
        marketplace_service.publish(
            db, payload.kind, payload.sourceId, payload.summary, user.full_name
        )
    )


# --------------------------------------------------------------- Administration
@router.get("/admin/overview", response_model=AdminOverview, summary="Administration data")
def admin_overview(db: DbSession, user=AdminOnly) -> AdminOverview:
    return AdminOverview(
        users=[_user_out(u) for u in admin_service.users(db)],
        roles=[RoleOut(**r) for r in admin_service.roles(db)],
        organizations=[OrgOut.model_validate(o) for o in admin_service.organizations(db)],
        apiKeys=[ApiKeyOut.model_validate(k) for k in admin_service.api_keys(db)],
        stats=admin_service.stats(db),
    )


@router.post("/admin/users", response_model=AdminUserOut,
             status_code=status.HTTP_201_CREATED, summary="Create a user")
def create_user(payload: UserCreate, db: DbSession, user=AdminOnly) -> AdminUserOut:
    return _user_out(admin_service.create_user(db, payload, user.full_name))


@router.patch("/admin/users/{user_id}", response_model=AdminUserOut, summary="Update a user")
def update_user(
    user_id: int, payload: UserUpdate, db: DbSession, user=AdminOnly
) -> AdminUserOut:
    return _user_out(admin_service.update_user(db, user_id, payload, user.full_name))


@router.get("/admin/audit", response_model=list[AuditOut], summary="Audit log")
def audit(db: DbSession, user=AdminOnly) -> list[AuditOut]:
    return [AuditOut.model_validate(a) for a in admin_service.audit(db)]


@router.post("/admin/api-keys", response_model=ApiKeyCreated,
             status_code=status.HTTP_201_CREATED, summary="Issue an API key")
def create_key(payload: ApiKeyCreate, db: DbSession, user=AdminOnly) -> ApiKeyCreated:
    key, secret = admin_service.create_api_key(db, payload.name, payload.scopes, user)
    return ApiKeyCreated(key=ApiKeyOut.model_validate(key), secret=secret)


@router.post("/admin/api-keys/{key_id}/revoke", response_model=ApiKeyOut,
             summary="Revoke an API key")
def revoke_key(key_id: str, db: DbSession, user=AdminOnly) -> ApiKeyOut:
    return ApiKeyOut.model_validate(admin_service.revoke_api_key(db, key_id, user.full_name))


# -------------------------------------------------------------------- Settings
@router.patch("/settings/profile", response_model=UserOut, summary="Update your profile")
def update_profile(payload: ProfileUpdate, db: DbSession, user: CurrentUser) -> UserOut:
    user.full_name = payload.fullName
    user.job_title = payload.jobTitle or None
    db.commit()
    db.refresh(user)
    record_audit(db, actor=user.full_name, action="profile.update", target=user.email)
    return UserOut.model_validate(user)


@router.post("/settings/password", summary="Change your password")
def change_password(payload: PasswordChange, db: DbSession, user: CurrentUser) -> dict:
    if not verify_password(payload.currentPassword, user.hashed_password):
        record_audit(
            db, actor=user.full_name, action="password.change",
            target=user.email, outcome="denied", detail="Current password did not match",
        )
        return {"success": False, "message": "Your current password is incorrect."}

    user.hashed_password = hash_password(payload.newPassword)
    db.commit()
    record_audit(db, actor=user.full_name, action="password.change", target=user.email)
    return {"success": True, "message": "Password updated."}


# =========================================================== MCP servers
@mcp_router.get("", response_model=MCPServerListResponse, summary="List MCP servers")
def list_mcp_servers(db: DbSession, user: CurrentUser) -> MCPServerListResponse:
    return MCPServerListResponse(
        servers=[MCPServerOut(**mcp_service.to_out(s)) for s in mcp_service.list_servers(db)]
    )


@mcp_router.post("", response_model=MCPServerOut, status_code=status.HTTP_201_CREATED,
                 summary="Register an MCP server")
def create_mcp_server(
    payload: MCPServerCreate, db: DbSession, user: CurrentUser
) -> MCPServerOut:
    server = mcp_service.create(db, payload, created_by=user.full_name)
    return MCPServerOut(**mcp_service.to_out(server))


@mcp_router.get("/{server_id}", response_model=MCPServerOut, summary="Get one MCP server")
def get_mcp_server(server_id: str, db: DbSession, user: CurrentUser) -> MCPServerOut:
    return MCPServerOut(**mcp_service.to_out(mcp_service.get(db, server_id)))


@mcp_router.put("/{server_id}", response_model=MCPServerOut, summary="Update an MCP server")
def update_mcp_server(
    server_id: str, payload: MCPServerCreate, db: DbSession, user: CurrentUser
) -> MCPServerOut:
    return MCPServerOut(**mcp_service.to_out(mcp_service.update(db, server_id, payload)))


@mcp_router.delete("/{server_id}", status_code=status.HTTP_204_NO_CONTENT,
                   summary="Remove an MCP server and its mirrored tools")
def delete_mcp_server(server_id: str, db: DbSession, user: CurrentUser) -> None:
    mcp_service.delete(db, server_id)


@mcp_router.post("/{server_id}/discover", summary="Discover tools and mirror them")
def discover_mcp_tools(server_id: str, db: DbSession, user: CurrentUser) -> dict:
    return mcp_service.discover(db, server_id)


@mcp_router.get("/{server_id}/health", summary="Probe an MCP server")
def mcp_server_health(server_id: str, db: DbSession, user: CurrentUser) -> dict:
    return mcp_service.health(db, server_id)


@mcp_router.post("/{server_id}/call", summary="Invoke a tool on an MCP server")
def call_mcp_tool(
    server_id: str, payload: MCPCallRequest, db: DbSession, user: CurrentUser
) -> dict:
    return mcp_service.call_tool(db, server_id, payload.tool, payload.arguments)
