"""Marketplace, admin and settings schemas."""

from datetime import datetime
from typing import Literal

from pydantic import BaseModel, ConfigDict, EmailStr, Field

ListingKind = Literal["agent", "tool", "workflow", "crew"]


# ------------------------------------------------------------- Marketplace
class ListingOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    listingId: str = Field(validation_alias="listing_id")
    kind: ListingKind
    name: str
    summary: str
    description: str
    publisher: str
    version: str
    category: str
    tags: list[str]
    icon: str
    rating: float
    ratingsCount: int = Field(validation_alias="ratings_count")
    downloads: int
    verified: bool
    installed: bool
    createdAt: datetime = Field(validation_alias="created_at")


class ListingListResponse(BaseModel):
    listings: list[ListingOut]
    counts: dict[str, int]


class PublishRequest(BaseModel):
    kind: ListingKind
    sourceId: str
    summary: str = ""


class InstallResponse(BaseModel):
    listingId: str
    created: str
    name: str
    message: str


# -------------------------------------------------------------------- Admin
class AdminUserOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    email: EmailStr
    fullName: str = Field(validation_alias="full_name")
    jobTitle: str | None = Field(default=None, validation_alias="job_title")
    role: str = Field(validation_alias="role_name")
    isActive: bool = Field(validation_alias="is_active")
    isSuperuser: bool = Field(validation_alias="is_superuser")
    organizationName: str | None = None
    createdAt: datetime = Field(validation_alias="created_at")
    lastLoginAt: datetime | None = Field(default=None, validation_alias="last_login_at")


class UserCreate(BaseModel):
    email: EmailStr
    fullName: str = Field(min_length=2, max_length=160)
    password: str = Field(min_length=8, max_length=128)
    role: str = "viewer"
    jobTitle: str = ""
    organizationSlug: str | None = None


class UserUpdate(BaseModel):
    fullName: str | None = None
    jobTitle: str | None = None
    role: str | None = None
    isActive: bool | None = None


class RoleOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    name: str
    label: str
    description: str | None
    userCount: int = 0


class OrgOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    name: str
    slug: str
    plan: str
    description: str | None
    isActive: bool = Field(validation_alias="is_active")
    userCount: int = 0
    createdAt: datetime = Field(validation_alias="created_at")


class ApiKeyOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    keyId: str = Field(validation_alias="key_id")
    name: str
    prefix: str
    scopes: list[str]
    revoked: bool
    lastUsedAt: datetime | None = Field(default=None, validation_alias="last_used_at")
    createdAt: datetime = Field(validation_alias="created_at")


class ApiKeyCreate(BaseModel):
    name: str = Field(min_length=2, max_length=140)
    scopes: list[str] = Field(default_factory=lambda: ["read"])


class ApiKeyCreated(BaseModel):
    key: ApiKeyOut
    # Returned exactly once — never retrievable again.
    secret: str


class AuditOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    eventId: str = Field(validation_alias="event_id")
    actor: str
    action: str
    target: str
    outcome: str
    detail: str
    meta: dict
    createdAt: datetime = Field(validation_alias="created_at")


class AdminOverview(BaseModel):
    users: list[AdminUserOut]
    roles: list[RoleOut]
    organizations: list[OrgOut]
    apiKeys: list[ApiKeyOut]
    stats: dict


# ----------------------------------------------------------------- Settings
class ProfileUpdate(BaseModel):
    fullName: str = Field(min_length=2, max_length=160)
    jobTitle: str = ""


class PasswordChange(BaseModel):
    currentPassword: str
    newPassword: str = Field(min_length=8, max_length=128)


# ------------------------------------------------------------------- MCP
MCPTransport = Literal["http", "stdio"]
MCPStatus = Literal["Connected", "Disconnected", "Error"]


class MCPServerCreate(BaseModel):
    name: str = Field(min_length=2, max_length=120)
    description: str = ""
    transport: MCPTransport = "http"
    url: str = ""
    command: str = ""
    # Write-only: the token is accepted here but never returned.
    authToken: str = ""
    enabled: bool = True


class MCPToolDescriptor(BaseModel):
    name: str
    description: str = ""


class MCPServerOut(BaseModel):
    serverId: str
    name: str
    description: str
    transport: str
    url: str
    command: str
    hasAuthToken: bool
    status: MCPStatus
    lastError: str | None = None
    enabled: bool
    toolCount: int
    discoveredTools: list[MCPToolDescriptor]
    createdBy: str
    createdAt: datetime
    lastSeenAt: datetime | None = None


class MCPServerListResponse(BaseModel):
    servers: list[MCPServerOut]


class MCPCallRequest(BaseModel):
    tool: str = Field(min_length=1, max_length=200)
    arguments: dict = Field(default_factory=dict)
