"""Administration & Security Center schemas — the Sprint 6 wire contract.

These mirror `frontend/types/admin.ts` field for field. Two mappings are worth
naming because they are not one-to-one with the database:

* **`firstName` / `lastName` over a single `full_name` column.** The stored
  shape is one string; splitting on write and rejoining on read keeps the
  column (and every query that reads it) untouched while giving the admin UI
  the two fields it edits. The split is on the first space: everything after it
  is the surname, so "Ana Maria de Souza" round-trips unchanged.

* **String identifiers over integer primary keys.** `userId`, `roleId` and
  `organizationId` are strings in the contract. Roles and organisations use
  their existing unique slugs; users use the stringified primary key, since an
  email is mutable and makes a poor identifier.
"""

from datetime import UTC, datetime
from typing import Literal

from pydantic import BaseModel, ConfigDict, EmailStr, Field, model_validator

UserStatus = Literal["Active", "Inactive", "Pending", "Suspended", "Locked"]
SecuritySeverity = Literal["Info", "Low", "Medium", "High", "Critical"]
SecurityCategory = Literal["Authentication", "Authorization", "API", "System", "Threat"]
Edition = Literal["Community", "Professional", "Enterprise"]


def split_name(full_name: str) -> tuple[str, str]:
    first, _, last = (full_name or "").strip().partition(" ")
    return first, last


# Action prefixes that predate the resource column and do not match the name
# the current code writes. Without this the audit filter offers both 'apikey'
# and 'api_key' as separate options meaning the same thing.
_RESOURCE_ALIASES = {
    "apikey": "api_key",
    "auth": "session",
    "password": "user",
    "profile": "user",
}


def derive_resource(action: str) -> str:
    """The resource an action belongs to, from its dotted prefix.

    Shared by the read path and the historical backfill so a row's resource is
    the same value whichever produced it.
    """
    prefix = (action or "").split(".")[0]
    return _RESOURCE_ALIASES.get(prefix, prefix) or "platform"


def join_name(first: str, last: str) -> str:
    return f"{(first or '').strip()} {(last or '').strip()}".strip()


# ------------------------------------------------------------------- User
class AdminUserOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    userId: str
    firstName: str
    lastName: str
    email: EmailStr
    avatarUrl: str | None = None
    organizationId: str
    organizationName: str | None = None
    roleIds: list[str]
    status: UserStatus
    isSuperuser: bool = False
    lastLoginAt: datetime | None = None
    createdAt: datetime
    updatedAt: datetime

    @classmethod
    def from_user(cls, user) -> "AdminUserOut":
        first, last = split_name(user.full_name)
        return cls(
            userId=str(user.id),
            firstName=first,
            lastName=last,
            email=user.email,
            avatarUrl=user.avatar_url,
            organizationId=user.organization.slug if user.organization else "",
            organizationName=user.organization.name if user.organization else None,
            roleIds=user.role_names,
            status=user.status if user.status in _STATUSES else "Active",
            isSuperuser=user.is_superuser,
            lastLoginAt=user.last_login_at,
            createdAt=user.created_at,
            updatedAt=user.updated_at or user.created_at,
        )


_STATUSES = {"Active", "Inactive", "Pending", "Suspended", "Locked"}


class AdminUserCreate(BaseModel):
    firstName: str = Field(default="", max_length=80)
    lastName: str = Field(default="", max_length=80)
    email: EmailStr
    # Optional: when omitted the account is created in 'Pending' with an
    # unusable password, which is the invite flow rather than a silent default.
    password: str | None = Field(default=None, min_length=8, max_length=128)
    roleIds: list[str] = Field(default_factory=list)
    organizationId: str | None = None
    status: UserStatus = "Pending"
    jobTitle: str = ""

    # Accepted from the pre-Sprint-6 payload, which sent one `fullName` and a
    # single `role`. Kept so an existing client keeps working against the same
    # route rather than breaking on a field rename.
    fullName: str | None = Field(default=None, exclude=True)
    role: str | None = Field(default=None, exclude=True)

    @model_validator(mode="after")
    def _accept_legacy_shape(self) -> "AdminUserCreate":
        if self.fullName and not self.firstName:
            self.firstName, self.lastName = split_name(self.fullName)
        if self.role and not self.roleIds:
            self.roleIds = [self.role]
        if not self.firstName:
            raise ValueError("firstName (or fullName) is required")
        # A legacy caller supplying a password expects an immediately usable
        # account, which is what that route always created.
        if self.password and self.fullName:
            self.status = "Active"
        return self


class AdminUserUpdate(BaseModel):
    firstName: str | None = None
    lastName: str | None = None
    email: EmailStr | None = None
    roleIds: list[str] | None = None
    organizationId: str | None = None
    status: UserStatus | None = None
    jobTitle: str | None = None


class AssignRolesRequest(BaseModel):
    roleIds: list[str] = Field(default_factory=list)


class PasswordResetRequest(BaseModel):
    # Omitted means "generate one and return it once".
    newPassword: str | None = Field(default=None, min_length=8, max_length=128)


class PasswordResetResponse(BaseModel):
    userId: str
    # Present only when the server generated the password.
    temporaryPassword: str | None = None
    mustChangePassword: bool


class BulkUserRequest(BaseModel):
    userIds: list[str] = Field(min_length=1)
    action: Literal["enable", "disable", "suspend", "delete", "assignRole"]
    roleId: str | None = None


class BulkUserResponse(BaseModel):
    affected: int
    skipped: list[str] = Field(default_factory=list)
    message: str


class UserListResponse(BaseModel):
    users: list[AdminUserOut]


# ----------------------------------------------------------- Organisation
class OrganizationOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    organizationId: str
    name: str
    description: str | None = None
    tenantId: str
    plan: str
    isActive: bool
    userCount: int = 0
    createdAt: datetime
    updatedAt: datetime


class OrganizationListResponse(BaseModel):
    organizations: list[OrganizationOut]


class TenantOut(BaseModel):
    tenantId: str
    name: str
    plan: Edition
    active: bool
    userCount: int
    workflowCount: int
    storageUsedGB: float
    createdAt: datetime


class TenantListResponse(BaseModel):
    tenants: list[TenantOut]


# -------------------------------------------------------------------- RBAC
class PermissionOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    permissionId: str = Field(validation_alias="permission_id")
    resource: str
    action: str
    description: str


class PermissionListResponse(BaseModel):
    permissions: list[PermissionOut]


class RoleOut(BaseModel):
    roleId: str
    name: str
    description: str
    systemRole: bool
    isDefault: bool = False
    inheritsFrom: str | None = None
    permissions: list[str]
    userCount: int = 0


class RoleListResponse(BaseModel):
    roles: list[RoleOut]


class RoleCreate(BaseModel):
    name: str = Field(min_length=2, max_length=80)
    description: str = ""
    permissions: list[str] = Field(default_factory=list)
    inheritsFrom: str | None = None
    isDefault: bool = False


class RoleUpdate(BaseModel):
    name: str | None = None
    description: str | None = None
    permissions: list[str] | None = None
    inheritsFrom: str | None = None
    isDefault: bool | None = None


# ---------------------------------------------------------------- API keys
class APIKeyOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    apiKeyId: str = Field(validation_alias="key_id")
    name: str
    prefix: str
    createdBy: str = Field(validation_alias="created_by")
    scopes: list[str]
    expiresAt: datetime | None = Field(default=None, validation_alias="expires_at")
    # Derived in `from_key`, not stored — the ORM row has `revoked` and
    # `expires_at`, and "active" is the conjunction of both. Defaulted so
    # validation does not demand an attribute the model does not have.
    active: bool = False
    lastUsedAt: datetime | None = Field(default=None, validation_alias="last_used_at")
    usageCount: int = Field(default=0, validation_alias="usage_count")
    createdAt: datetime = Field(validation_alias="created_at")

    @classmethod
    def from_key(cls, key) -> "APIKeyOut":
        payload = cls.model_validate(key, from_attributes=True)
        # `active` is derived, not stored: a key is usable only while it is
        # un-revoked *and* un-expired, which is exactly what verification checks.
        payload.active = not key.revoked and not _expired(key.expires_at)
        return payload


def _expired(expires_at: datetime | None) -> bool:
    if expires_at is None:
        return False
    # Stored timestamps are naive UTC; normalise before comparing.
    now = datetime.now(UTC).replace(tzinfo=None)
    reference = expires_at.replace(tzinfo=None) if expires_at.tzinfo else expires_at
    return reference < now


class APIKeyListResponse(BaseModel):
    apiKeys: list[APIKeyOut]


class APIKeyCreateRequest(BaseModel):
    name: str = Field(min_length=2, max_length=140)
    scopes: list[str] = Field(default_factory=lambda: ["read"])
    # Days until expiry; omitted means a non-expiring key.
    expiresInDays: int | None = Field(default=None, ge=1, le=3650)


class APIKeyCreatedResponse(BaseModel):
    apiKey: APIKeyOut
    # Shown exactly once — only the hash is stored.
    secret: str


# ---------------------------------------------------------------- Sessions
class UserSessionOut(BaseModel):
    # populate_by_name: the view joins a session to its user and builds this by
    # field name, while the aliases let it also validate straight off the ORM row.
    model_config = ConfigDict(from_attributes=True, populate_by_name=True)

    sessionId: str = Field(validation_alias="session_id")
    userId: str
    userEmail: str = ""
    ipAddress: str = Field(validation_alias="ip_address")
    device: str
    browser: str
    location: str | None = None
    active: bool
    createdAt: datetime = Field(validation_alias="created_at")
    expiresAt: datetime = Field(validation_alias="expires_at")


class SessionListResponse(BaseModel):
    sessions: list[UserSessionOut]


class LoginHistoryOut(BaseModel):
    model_config = ConfigDict(from_attributes=True, populate_by_name=True)

    loginId: str = Field(validation_alias="login_id")
    userId: str
    email: str
    timestamp: datetime = Field(validation_alias="created_at")
    ipAddress: str = Field(validation_alias="ip_address")
    location: str | None = None
    success: bool
    reason: str | None = None


class LoginHistoryResponse(BaseModel):
    history: list[LoginHistoryOut]


# ------------------------------------------------------------------ Audit
class AuditLogOut(BaseModel):
    model_config = ConfigDict(from_attributes=True, populate_by_name=True)

    auditId: str = Field(validation_alias="event_id")
    actor: str
    action: str
    resource: str
    resourceId: str = Field(validation_alias="resource_id")
    outcome: str = "success"
    timestamp: datetime = Field(validation_alias="created_at")
    ipAddress: str | None = Field(default=None, validation_alias="ip_address")
    details: dict = Field(default_factory=dict)

    @classmethod
    def from_row(cls, row) -> "AuditLogOut":
        payload = cls.model_validate(row, from_attributes=True)
        # Rows written before the resource/resourceId split only carry `target`.
        # Deriving from it beats showing an empty column for all of history.
        if not payload.resource:
            payload.resource = derive_resource(row.action)
        if not payload.resourceId:
            payload.resourceId = row.target or ""
        payload.details = {**(row.meta or {}), "detail": row.detail} if row.detail else (row.meta or {})
        return payload


class AuditLogResponse(BaseModel):
    auditLogs: list[AuditLogOut]


# --------------------------------------------------------- Security events
class SecurityEventOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    eventId: str = Field(validation_alias="event_id")
    severity: SecuritySeverity
    category: SecurityCategory
    title: str
    description: str
    createdAt: datetime = Field(validation_alias="created_at")
    acknowledged: bool
    acknowledgedBy: str | None = Field(default=None, validation_alias="acknowledged_by")


class SecurityEventResponse(BaseModel):
    events: list[SecurityEventOut]


class SecurityDashboardOut(BaseModel):
    activeUsers: int
    activeSessions: int
    failedLogins24h: int
    criticalAlerts: int
    apiKeys: int
    expiringKeys: int
    suspiciousActivities: int
    mfaEnabled: bool
    mfaEnrolledUsers: int
    recommendations: list["SecurityRecommendation"] = Field(default_factory=list)
    compliance: list["ComplianceIndicator"] = Field(default_factory=list)


class SecurityRecommendation(BaseModel):
    id: str
    title: str
    detail: str
    severity: SecuritySeverity
    # False when the platform cannot yet verify the control; the UI labels it
    # 'not assessed' rather than implying a pass.
    assessed: bool = True
    passing: bool = False


class ComplianceIndicator(BaseModel):
    control: str
    status: Literal["Met", "Partial", "Unmet", "Not assessed"]
    detail: str


# --------------------------------------------------------------- Settings
class PlatformSettingOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    key: str
    category: str
    value: str
    valueType: str = Field(validation_alias="value_type")
    description: str | None = None
    editable: bool
    secret: bool = False
    restartRequired: bool = Field(default=False, validation_alias="restart_required")
    updatedAt: datetime | None = Field(default=None, validation_alias="updated_at")
    updatedBy: str | None = Field(default=None, validation_alias="updated_by")


class PlatformSettingsResponse(BaseModel):
    settings: list[PlatformSettingOut]


class SettingUpdate(BaseModel):
    value: str


# --------------------------------------------------------------- Licensing
class LicenseOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    licenseId: str = Field(validation_alias="license_id")
    edition: Edition
    issuedTo: str = Field(default="", validation_alias="issued_to")
    maxUsers: int = Field(validation_alias="max_users")
    maxAgents: int = Field(validation_alias="max_agents")
    maxWorkflows: int = Field(validation_alias="max_workflows")
    expiresAt: datetime | None = Field(default=None, validation_alias="expires_at")
    active: bool
    # Live consumption, so the UI can show usage against the entitlement.
    usedUsers: int = 0
    usedAgents: int = 0
    usedWorkflows: int = 0


# -------------------------------------------------------------- Dashboard
class AdministrationDashboardOut(BaseModel):
    users: int
    activeUsers: int
    organizations: int
    tenants: int
    roles: int
    apiKeys: int
    activeSessions: int
    auditEvents: int
    security: SecurityDashboardOut


SecurityDashboardOut.model_rebuild()
