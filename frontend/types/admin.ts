/**
 * Administration & Security Center domain model (Sprint 6).
 *
 * Mirrors `backend/app/schemas/admin.py`. Two conventions carried from there:
 *
 * - Identifiers are strings. `roleId` and `organizationId` are the stable
 *   slugs, not surrogate keys, so they survive a database rebuild.
 * - A user is `firstName` / `lastName` here over a single stored column; the
 *   backend splits on the first space and rejoins on write.
 */

/* ==========================================================================
 * User
 * ========================================================================== */

export type UserStatus = 'Active' | 'Inactive' | 'Pending' | 'Suspended' | 'Locked';

export interface User {
  userId: string;
  firstName: string;
  lastName: string;
  email: string;
  avatarUrl?: string | null;
  organizationId: string;
  organizationName?: string | null;
  roleIds: string[];
  status: UserStatus;
  /** A superuser cannot be suspended or deleted; the UI disables those actions. */
  isSuperuser: boolean;
  lastLoginAt?: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface UserFormData {
  firstName: string;
  lastName: string;
  email: string;
  /** Omitted creates an invited account in 'Pending' with no usable password. */
  password?: string;
  roleIds: string[];
  organizationId?: string;
  status: UserStatus;
  jobTitle?: string;
}

export type BulkUserAction = 'enable' | 'disable' | 'suspend' | 'delete' | 'assignRole';

export interface BulkUserResult {
  affected: number;
  /** Accounts deliberately left alone, e.g. superusers. */
  skipped: string[];
  message: string;
}

export interface PasswordResetResult {
  userId: string;
  /** Present only when the server generated one — shown once, never stored. */
  temporaryPassword: string | null;
  mustChangePassword: boolean;
}

/* ==========================================================================
 * Organization & Tenant
 * ========================================================================== */

export interface Organization {
  organizationId: string;
  name: string;
  description?: string | null;
  tenantId: string;
  plan: string;
  isActive: boolean;
  userCount: number;
  createdAt: string;
  updatedAt: string;
}

export type TenantPlan = 'Community' | 'Professional' | 'Enterprise';

export interface Tenant {
  tenantId: string;
  name: string;
  plan: TenantPlan;
  active: boolean;
  userCount: number;
  workflowCount: number;
  storageUsedGB: number;
  createdAt: string;
}

/* ==========================================================================
 * Role & Permission
 * ========================================================================== */

export interface Role {
  roleId: string;
  name: string;
  description: string;
  /** Built-in. Cannot be deleted, and 'admin' cannot have grants removed. */
  systemRole: boolean;
  isDefault: boolean;
  /** Grants are inherited from this role, one level deep. */
  inheritsFrom?: string | null;
  /** Effective grants, inherited ones included. */
  permissions: string[];
  userCount: number;
}

export interface RoleFormData {
  name: string;
  description: string;
  permissions: string[];
  inheritsFrom?: string | null;
  isDefault?: boolean;
}

export interface Permission {
  permissionId: string;
  resource: string;
  action: string;
  description: string;
}

/* ==========================================================================
 * API Key
 * ========================================================================== */

export interface APIKey {
  apiKeyId: string;
  name: string;
  prefix: string;
  createdBy: string;
  scopes: string[];
  expiresAt?: string | null;
  /** Derived server-side: neither revoked nor past its expiry. */
  active: boolean;
  lastUsedAt?: string | null;
  usageCount: number;
  createdAt: string;
}

export interface APIKeyIssued {
  apiKey: APIKey;
  /** Returned exactly once. Only a hash is stored. */
  secret: string;
}

/* ==========================================================================
 * Session & Login History
 * ========================================================================== */

export interface UserSession {
  sessionId: string;
  userId: string;
  userEmail: string;
  ipAddress: string;
  device: string;
  browser: string;
  /** Null unless a geo-IP provider is configured — never inferred from the IP. */
  location?: string | null;
  active: boolean;
  createdAt: string;
  expiresAt: string;
}

export interface LoginHistory {
  loginId: string;
  userId: string;
  email: string;
  timestamp: string;
  ipAddress: string;
  location?: string | null;
  success: boolean;
  reason?: string | null;
}

/* ==========================================================================
 * Audit Log
 * ========================================================================== */

export interface AuditLog {
  auditId: string;
  actor: string;
  action: string;
  resource: string;
  resourceId: string;
  outcome: string;
  timestamp: string;
  ipAddress?: string | null;
  details: Record<string, unknown>;
}

export interface AuditQuery {
  q?: string;
  resource?: string;
  actor?: string;
  outcome?: string;
  start?: string;
  end?: string;
  limit?: number;
}

export interface AuditLogResponse {
  auditLogs: AuditLog[];
  /** Distinct resource kinds present, for the filter dropdown. */
  resources: string[];
}

/* ==========================================================================
 * Security
 * ========================================================================== */

export type SecuritySeverity = 'Info' | 'Low' | 'Medium' | 'High' | 'Critical';

export type SecurityCategory =
  | 'Authentication'
  | 'Authorization'
  | 'API'
  | 'System'
  | 'Threat';

export interface SecurityEvent {
  eventId: string;
  severity: SecuritySeverity;
  category: SecurityCategory;
  title: string;
  description: string;
  createdAt: string;
  acknowledged: boolean;
  acknowledgedBy?: string | null;
}

export interface SecurityRecommendation {
  id: string;
  title: string;
  detail: string;
  severity: SecuritySeverity;
  /** False when the platform cannot verify the control — shown as 'not assessed'. */
  assessed: boolean;
  passing: boolean;
}

export type ComplianceStatus = 'Met' | 'Partial' | 'Unmet' | 'Not assessed';

export interface ComplianceIndicator {
  control: string;
  status: ComplianceStatus;
  detail: string;
}

export interface SecurityDashboard {
  activeUsers: number;
  activeSessions: number;
  failedLogins24h: number;
  criticalAlerts: number;
  apiKeys: number;
  expiringKeys: number;
  suspiciousActivities: number;
  /** No MFA provider is integrated yet; false with 0 enrolled is the honest state. */
  mfaEnabled: boolean;
  mfaEnrolledUsers: number;
  recommendations: SecurityRecommendation[];
  compliance: ComplianceIndicator[];
}

/* ==========================================================================
 * Platform Settings
 * ========================================================================== */

export type SettingValueType = 'string' | 'boolean' | 'number' | 'secret';

export interface PlatformSetting {
  key: string;
  category: string;
  value: string;
  valueType: SettingValueType;
  description?: string | null;
  editable: boolean;
  /** Stored value is never returned; `value` arrives masked. */
  secret: boolean;
  /** Read from the environment at boot — a change needs a restart to take effect. */
  restartRequired: boolean;
  updatedAt?: string | null;
  updatedBy?: string | null;
}

/* ==========================================================================
 * License
 * ========================================================================== */

export interface License {
  licenseId: string;
  edition: TenantPlan;
  issuedTo: string;
  maxUsers: number;
  maxAgents: number;
  maxWorkflows: number;
  expiresAt?: string | null;
  active: boolean;
  usedUsers: number;
  usedAgents: number;
  usedWorkflows: number;
}

/* ==========================================================================
 * Dashboards & health
 * ========================================================================== */

export interface AdministrationDashboard {
  users: number;
  activeUsers: number;
  organizations: number;
  tenants: number;
  roles: number;
  apiKeys: number;
  activeSessions: number;
  auditEvents: number;
  security: SecurityDashboard;
}

export type HealthStatus = 'ok' | 'degraded' | 'error' | 'not-configured';

export interface AdminHealthCheck {
  component: string;
  status: HealthStatus;
  detail: string;
}

export interface AdminHealth {
  status: HealthStatus;
  checks: AdminHealthCheck[];
  checkedAt: string;
}

/* ==========================================================================
 * List envelopes
 * ========================================================================== */

export interface UserListResponse {
  users: User[];
}
export interface OrganizationListResponse {
  organizations: Organization[];
}
export interface TenantListResponse {
  tenants: Tenant[];
}
export interface RoleListResponse {
  roles: Role[];
}
export interface PermissionListResponse {
  permissions: Permission[];
}
export interface APIKeyListResponse {
  apiKeys: APIKey[];
}
export interface SessionListResponse {
  sessions: UserSession[];
}
export interface LoginHistoryResponse {
  history: LoginHistory[];
}
export interface SecurityEventResponse {
  events: SecurityEvent[];
}
export interface PlatformSettingsResponse {
  settings: PlatformSetting[];
}
