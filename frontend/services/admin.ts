'use client';

/**
 * Administration & Security API layer (Sprint 6).
 *
 * Shaped as the class-with-singleton the sprint brief specifies, but built on
 * the project's existing `services/api` helpers so it inherits the bearer-token
 * interceptor, the single-flight refresh on 401 and the shared `ApiError`
 * normalisation rather than re-implementing any of it.
 *
 * Methods unwrap list envelopes (`{ users: [...] }` → `User[]`) so callers deal
 * in domain objects; the two that carry extra data alongside the list —
 * audit, which also returns the resource filter options — return it whole.
 */

import { get, post, put, remove } from '@/services/api';
import type {
  AdministrationDashboard,
  AdminHealth,
  APIKey,
  APIKeyIssued,
  APIKeyListResponse,
  AuditLogResponse,
  AuditQuery,
  BulkUserAction,
  BulkUserResult,
  License,
  LoginHistory,
  LoginHistoryResponse,
  Organization,
  OrganizationListResponse,
  PasswordResetResult,
  Permission,
  PermissionListResponse,
  PlatformSetting,
  PlatformSettingsResponse,
  Role,
  RoleFormData,
  RoleListResponse,
  SecurityDashboard,
  SecurityEvent,
  SecurityEventResponse,
  SessionListResponse,
  Tenant,
  TenantListResponse,
  User,
  UserFormData,
  UserListResponse,
  UserSession,
  UserStatus,
} from '@/types/admin';

class AdminService {
  /* ==================================================== Dashboard & health */

  async dashboard(): Promise<AdministrationDashboard> {
    return get<AdministrationDashboard>('/admin/dashboard');
  }

  async securityDashboard(): Promise<SecurityDashboard> {
    return get<SecurityDashboard>('/admin/security/dashboard');
  }

  async statistics(): Promise<Record<string, number>> {
    return get<Record<string, number>>('/admin/statistics');
  }

  async health(): Promise<AdminHealth> {
    return get<AdminHealth>('/admin/health');
  }

  /* ================================================================= Users */

  async users(): Promise<User[]> {
    return (await get<UserListResponse>('/admin/users')).users;
  }

  async user(userId: string): Promise<User> {
    return get<User>(`/admin/users/${userId}`);
  }

  async createUser(data: UserFormData): Promise<User> {
    return post<User>('/admin/users', data);
  }

  async updateUser(userId: string, data: Partial<UserFormData>): Promise<User> {
    return put<User>(`/admin/users/${userId}`, data);
  }

  async deleteUser(userId: string): Promise<void> {
    await remove<void>(`/admin/users/${userId}`);
  }

  async setUserStatus(userId: string, status: UserStatus): Promise<User> {
    return post<User>(`/admin/users/${userId}/status`, { status });
  }

  /** Omit `newPassword` to have the server generate and return one, once. */
  async resetPassword(userId: string, newPassword?: string): Promise<PasswordResetResult> {
    return post<PasswordResetResult>(`/admin/users/${userId}/reset-password`, {
      ...(newPassword ? { newPassword } : {}),
    });
  }

  async bulkUsers(
    userIds: string[],
    action: BulkUserAction,
    roleId?: string,
  ): Promise<BulkUserResult> {
    return post<BulkUserResult>('/admin/users/bulk', {
      userIds,
      action,
      ...(roleId ? { roleId } : {}),
    });
  }

  /* ============================================ Organizations and tenants */

  async organizations(): Promise<Organization[]> {
    return (await get<OrganizationListResponse>('/admin/organizations')).organizations;
  }

  async tenants(): Promise<Tenant[]> {
    return (await get<TenantListResponse>('/admin/tenants')).tenants;
  }

  /* ================================================================== RBAC */

  async roles(): Promise<Role[]> {
    return (await get<RoleListResponse>('/admin/roles')).roles;
  }

  async permissions(): Promise<Permission[]> {
    return (await get<PermissionListResponse>('/admin/permissions')).permissions;
  }

  async createRole(data: RoleFormData): Promise<Role> {
    return post<Role>('/admin/roles', data);
  }

  async updateRole(roleId: string, data: Partial<RoleFormData>): Promise<Role> {
    return put<Role>(`/admin/roles/${roleId}`, data);
  }

  async deleteRole(roleId: string): Promise<void> {
    await remove<void>(`/admin/roles/${roleId}`);
  }

  /** Replaces the grant set wholesale — the permission matrix saves as a set. */
  async setRolePermissions(roleId: string, permissions: string[]): Promise<Role> {
    return post<Role>(`/admin/roles/${roleId}/permissions`, { permissions });
  }

  async assignRoles(userId: string, roleIds: string[]): Promise<User> {
    return post<User>(`/admin/users/${userId}/roles`, { roleIds });
  }

  /* ============================================================== API keys */

  async apiKeys(): Promise<APIKey[]> {
    return (await get<APIKeyListResponse>('/admin/api-keys')).apiKeys;
  }

  async createApiKey(
    name: string,
    scopes: string[],
    expiresInDays?: number | null,
  ): Promise<APIKeyIssued> {
    return post<APIKeyIssued>('/admin/api-keys', {
      name,
      scopes,
      ...(expiresInDays ? { expiresInDays } : {}),
    });
  }

  /** Returns a new secret. The previous one stops working immediately. */
  async rotateApiKey(apiKeyId: string): Promise<APIKeyIssued> {
    return post<APIKeyIssued>(`/admin/api-keys/${apiKeyId}/rotate`, {});
  }

  async revokeApiKey(apiKeyId: string): Promise<APIKey> {
    return post<APIKey>(`/admin/api-keys/${apiKeyId}/revoke`, {});
  }

  /** `null` removes the expiry entirely. */
  async setApiKeyExpiry(apiKeyId: string, expiresInDays: number | null): Promise<APIKey> {
    return put<APIKey>(`/admin/api-keys/${apiKeyId}/expiry`, { expiresInDays });
  }

  /* ============================================================== Sessions */

  async sessions(activeOnly = false): Promise<UserSession[]> {
    const response = await get<SessionListResponse>(
      '/admin/sessions',
      activeOnly ? { active: 'true' } : undefined,
    );
    return response.sessions;
  }

  async terminateSession(sessionId: string): Promise<void> {
    await post<{ sessionId: string; active: boolean }>(
      `/admin/sessions/${sessionId}/terminate`,
      {},
    );
  }

  async loginHistory(limit = 200): Promise<LoginHistory[]> {
    return (await get<LoginHistoryResponse>('/admin/login-history', { limit })).history;
  }

  /* ================================================================= Audit */

  async auditLogs(query: AuditQuery = {}): Promise<AuditLogResponse> {
    return get<AuditLogResponse>('/admin/audit', query as Record<string, unknown>);
  }

  /**
   * Downloads the current selection as CSV.
   *
   * Goes through `api` rather than a bare link so the request still carries the
   * bearer token — the export endpoint is admin-only like every other one.
   */
  async exportAuditCsv(query: AuditQuery = {}): Promise<Blob> {
    const { api } = await import('@/services/api');
    const response = await api.get('/admin/audit/export', {
      params: query,
      responseType: 'blob',
    });
    return response.data as Blob;
  }

  /* ====================================================== Security events */

  async securityEvents(): Promise<SecurityEvent[]> {
    return (await get<SecurityEventResponse>('/admin/security/events')).events;
  }

  async acknowledgeSecurityEvent(eventId: string): Promise<SecurityEvent> {
    return put<SecurityEvent>(`/admin/security/events/${eventId}/acknowledge`, {});
  }

  /** Forces a re-scan instead of waiting for the next dashboard read. */
  async evaluateSecurity(): Promise<{ evaluated: boolean; openEvents: number }> {
    return post<{ evaluated: boolean; openEvents: number }>('/admin/security/evaluate', {});
  }

  /* ============================================================== Settings */

  async settings(): Promise<PlatformSetting[]> {
    return (await get<PlatformSettingsResponse>('/admin/settings')).settings;
  }

  async updateSetting(key: string, value: string): Promise<PlatformSetting> {
    return put<PlatformSetting>(`/admin/settings/${key}`, { value });
  }

  /* ============================================================= Licensing */

  async license(): Promise<License> {
    return get<License>('/admin/license');
  }
}

const adminService = new AdminService();

export default adminService;
export { adminService };
