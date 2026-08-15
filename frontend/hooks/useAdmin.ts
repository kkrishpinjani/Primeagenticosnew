'use client';

/**
 * Central administration state (Sprint 6).
 *
 * The page and its panels stay presentational; every fetch and mutation lives
 * here. Three decisions worth stating:
 *
 * - **A failed sub-request degrades one panel, not the console.** The initial
 *   load uses `allSettled`, so a licence endpoint returning 404 on a fresh
 *   install leaves the other eleven panels working instead of blanking the
 *   page behind one error banner.
 * - **Mutations refresh only what they touched.** Re-running all twelve
 *   requests after toggling a single setting made the whole page flicker.
 * - **Errors are surfaced, never swallowed.** Each mutation rethrows after
 *   recording the message, so the calling component can keep its dialog open
 *   and show what went wrong.
 */

import * as React from 'react';

import adminService from '@/services/admin';
import type {
  AdministrationDashboard,
  AdminHealth,
  APIKey,
  APIKeyIssued,
  AuditLog,
  AuditQuery,
  BulkUserAction,
  BulkUserResult,
  License,
  LoginHistory,
  Organization,
  PasswordResetResult,
  Permission,
  PlatformSetting,
  Role,
  RoleFormData,
  SecurityDashboard,
  SecurityEvent,
  Tenant,
  User,
  UserFormData,
  UserSession,
  UserStatus,
} from '@/types/admin';

function message(err: unknown, fallback: string): string {
  return err instanceof Error ? err.message : fallback;
}

export interface UseAdminResult {
  /* data */
  dashboard: AdministrationDashboard | null;
  securityDashboard: SecurityDashboard | null;
  users: User[];
  filteredUsers: User[];
  organizations: Organization[];
  tenants: Tenant[];
  roles: Role[];
  permissions: Permission[];
  apiKeys: APIKey[];
  sessions: UserSession[];
  loginHistory: LoginHistory[];
  auditLogs: AuditLog[];
  auditResources: string[];
  securityEvents: SecurityEvent[];
  settings: PlatformSetting[];
  license: License | null;
  health: AdminHealth | null;

  /* status */
  loading: boolean;
  saving: boolean;
  error: string | null;
  /** Panels whose own request failed while the rest of the console loaded. */
  degraded: string[];

  /* search */
  search: string;
  setSearch: (value: string) => void;

  /* actions */
  refresh: () => Promise<void>;
  createUser: (data: UserFormData) => Promise<User>;
  updateUser: (userId: string, data: Partial<UserFormData>) => Promise<User>;
  deleteUser: (userId: string) => Promise<void>;
  setUserStatus: (userId: string, status: UserStatus) => Promise<void>;
  resetPassword: (userId: string, newPassword?: string) => Promise<PasswordResetResult>;
  bulkUsers: (
    userIds: string[],
    action: BulkUserAction,
    roleId?: string,
  ) => Promise<BulkUserResult>;
  assignRoles: (userId: string, roleIds: string[]) => Promise<void>;

  createRole: (data: RoleFormData) => Promise<Role>;
  updateRole: (roleId: string, data: Partial<RoleFormData>) => Promise<Role>;
  deleteRole: (roleId: string) => Promise<void>;
  setRolePermissions: (roleId: string, permissions: string[]) => Promise<void>;

  createApiKey: (
    name: string,
    scopes: string[],
    expiresInDays?: number | null,
  ) => Promise<APIKeyIssued>;
  rotateApiKey: (apiKeyId: string) => Promise<APIKeyIssued>;
  revokeApiKey: (apiKeyId: string) => Promise<void>;
  setApiKeyExpiry: (apiKeyId: string, expiresInDays: number | null) => Promise<void>;

  terminateSession: (sessionId: string) => Promise<void>;
  acknowledgeSecurityEvent: (eventId: string) => Promise<void>;
  updateSetting: (key: string, value: string) => Promise<void>;
  queryAudit: (query: AuditQuery) => Promise<void>;
  exportAudit: (query: AuditQuery) => Promise<void>;
}

export function useAdmin(): UseAdminResult {
  const [dashboard, setDashboard] = React.useState<AdministrationDashboard | null>(null);
  const [securityDashboard, setSecurityDashboard] = React.useState<SecurityDashboard | null>(null);
  const [users, setUsers] = React.useState<User[]>([]);
  const [organizations, setOrganizations] = React.useState<Organization[]>([]);
  const [tenants, setTenants] = React.useState<Tenant[]>([]);
  const [roles, setRoles] = React.useState<Role[]>([]);
  const [permissions, setPermissions] = React.useState<Permission[]>([]);
  const [apiKeys, setApiKeys] = React.useState<APIKey[]>([]);
  const [sessions, setSessions] = React.useState<UserSession[]>([]);
  const [loginHistory, setLoginHistory] = React.useState<LoginHistory[]>([]);
  const [auditLogs, setAuditLogs] = React.useState<AuditLog[]>([]);
  const [auditResources, setAuditResources] = React.useState<string[]>([]);
  const [securityEvents, setSecurityEvents] = React.useState<SecurityEvent[]>([]);
  const [settings, setSettings] = React.useState<PlatformSetting[]>([]);
  const [license, setLicense] = React.useState<License | null>(null);
  const [health, setHealth] = React.useState<AdminHealth | null>(null);

  const [loading, setLoading] = React.useState(true);
  const [saving, setSaving] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [degraded, setDegraded] = React.useState<string[]>([]);
  const [search, setSearch] = React.useState('');

  /* ------------------------------------------------------------- loading */

  const refresh = React.useCallback(async () => {
    setLoading(true);
    setError(null);

    const results = await Promise.allSettled([
      adminService.dashboard(),
      adminService.securityDashboard(),
      adminService.users(),
      adminService.organizations(),
      adminService.tenants(),
      adminService.roles(),
      adminService.permissions(),
      adminService.apiKeys(),
      adminService.sessions(),
      adminService.loginHistory(),
      adminService.auditLogs(),
      adminService.securityEvents(),
      adminService.settings(),
      adminService.license(),
      adminService.health(),
    ]);

    const labels = [
      'Dashboard', 'Security', 'Users', 'Organizations', 'Tenants', 'Roles',
      'Permissions', 'API keys', 'Sessions', 'Login history', 'Audit log',
      'Security events', 'Settings', 'Licence', 'Health',
    ];
    const setters: Array<(value: never) => void> = [
      setDashboard as never, setSecurityDashboard as never, setUsers as never,
      setOrganizations as never, setTenants as never, setRoles as never,
      setPermissions as never, setApiKeys as never, setSessions as never,
      setLoginHistory as never,
      // Audit returns an envelope carrying the filter options alongside the rows.
      ((value: { auditLogs: AuditLog[]; resources: string[] }) => {
        setAuditLogs(value.auditLogs);
        setAuditResources(value.resources ?? []);
      }) as never,
      setSecurityEvents as never, setSettings as never, setLicense as never,
      setHealth as never,
    ];

    const failures: string[] = [];
    results.forEach((result, index) => {
      if (result.status === 'fulfilled') {
        setters[index](result.value as never);
      } else {
        failures.push(labels[index]);
      }
    });

    setDegraded(failures);
    // Only a wholesale failure is a page-level error: if nothing loaded the
    // backend is unreachable, and a per-panel notice would be misleading.
    if (failures.length === results.length) {
      setError(
        message(
          (results[0] as PromiseRejectedResult).reason,
          'Unable to load administration data.',
        ),
      );
    }
    setLoading(false);
  }, []);

  React.useEffect(() => {
    void refresh();
  }, [refresh]);

  /** Re-reads only the slices a mutation can have changed. */
  const refreshSlice = React.useCallback(
    async (slices: Array<'users' | 'roles' | 'keys' | 'sessions' | 'security' | 'settings' | 'audit'>) => {
      const jobs: Promise<void>[] = [];

      if (slices.includes('users')) {
        jobs.push(adminService.users().then(setUsers));
      }
      if (slices.includes('roles')) {
        jobs.push(adminService.roles().then(setRoles));
      }
      if (slices.includes('keys')) {
        jobs.push(adminService.apiKeys().then(setApiKeys));
      }
      if (slices.includes('sessions')) {
        jobs.push(adminService.sessions().then(setSessions));
      }
      if (slices.includes('security')) {
        jobs.push(adminService.securityEvents().then(setSecurityEvents));
        jobs.push(adminService.securityDashboard().then(setSecurityDashboard));
      }
      if (slices.includes('settings')) {
        jobs.push(adminService.settings().then(setSettings));
      }
      if (slices.includes('audit')) {
        jobs.push(
          adminService.auditLogs().then((res) => {
            setAuditLogs(res.auditLogs);
            setAuditResources(res.resources ?? []);
          }),
        );
      }
      // The headline counters move with almost any change.
      jobs.push(adminService.dashboard().then(setDashboard));

      await Promise.allSettled(jobs);
    },
    [],
  );

  /**
   * Runs a mutation with the saving flag set, refreshes what it touched, and
   * rethrows so the caller can keep its dialog open on failure.
   */
  const mutate = React.useCallback(
    async <T>(
      run: () => Promise<T>,
      slices: Array<'users' | 'roles' | 'keys' | 'sessions' | 'security' | 'settings' | 'audit'>,
      fallback: string,
    ): Promise<T> => {
      setSaving(true);
      setError(null);
      try {
        const result = await run();
        await refreshSlice([...slices, 'audit']);
        return result;
      } catch (err) {
        setError(message(err, fallback));
        throw err;
      } finally {
        setSaving(false);
      }
    },
    [refreshSlice],
  );

  /* ------------------------------------------------------------- actions */

  const createUser = React.useCallback(
    (data: UserFormData) =>
      mutate(() => adminService.createUser(data), ['users'], 'Could not create the user.'),
    [mutate],
  );

  const updateUser = React.useCallback(
    (userId: string, data: Partial<UserFormData>) =>
      mutate(() => adminService.updateUser(userId, data), ['users'], 'Could not update the user.'),
    [mutate],
  );

  const deleteUser = React.useCallback(
    (userId: string) =>
      mutate(
        () => adminService.deleteUser(userId),
        ['users', 'sessions'],
        'Could not delete the user.',
      ),
    [mutate],
  );

  const setUserStatus = React.useCallback(
    async (userId: string, status: UserStatus) => {
      await mutate(
        () => adminService.setUserStatus(userId, status),
        ['users', 'sessions', 'security'],
        'Could not change the account status.',
      );
    },
    [mutate],
  );

  const resetPassword = React.useCallback(
    (userId: string, newPassword?: string) =>
      mutate(
        () => adminService.resetPassword(userId, newPassword),
        ['users', 'sessions', 'security'],
        'Could not reset the password.',
      ),
    [mutate],
  );

  const bulkUsers = React.useCallback(
    (userIds: string[], action: BulkUserAction, roleId?: string) =>
      mutate(
        () => adminService.bulkUsers(userIds, action, roleId),
        ['users', 'sessions'],
        'The bulk action did not complete.',
      ),
    [mutate],
  );

  const assignRoles = React.useCallback(
    async (userId: string, roleIds: string[]) => {
      await mutate(
        () => adminService.assignRoles(userId, roleIds),
        ['users', 'roles'],
        'Could not assign those roles.',
      );
    },
    [mutate],
  );

  const createRole = React.useCallback(
    (data: RoleFormData) =>
      mutate(() => adminService.createRole(data), ['roles'], 'Could not create the role.'),
    [mutate],
  );

  const updateRole = React.useCallback(
    (roleId: string, data: Partial<RoleFormData>) =>
      mutate(() => adminService.updateRole(roleId, data), ['roles'], 'Could not update the role.'),
    [mutate],
  );

  const deleteRole = React.useCallback(
    (roleId: string) =>
      mutate(
        () => adminService.deleteRole(roleId),
        ['roles', 'users'],
        'Could not delete the role.',
      ),
    [mutate],
  );

  const setRolePermissions = React.useCallback(
    async (roleId: string, perms: string[]) => {
      await mutate(
        () => adminService.setRolePermissions(roleId, perms),
        ['roles'],
        'Could not save those permissions.',
      );
    },
    [mutate],
  );

  const createApiKey = React.useCallback(
    (name: string, scopes: string[], expiresInDays?: number | null) =>
      mutate(
        () => adminService.createApiKey(name, scopes, expiresInDays),
        ['keys', 'security'],
        'Could not issue the key.',
      ),
    [mutate],
  );

  const rotateApiKey = React.useCallback(
    (apiKeyId: string) =>
      mutate(
        () => adminService.rotateApiKey(apiKeyId),
        ['keys', 'security'],
        'Could not rotate the key.',
      ),
    [mutate],
  );

  const revokeApiKey = React.useCallback(
    async (apiKeyId: string) => {
      await mutate(
        () => adminService.revokeApiKey(apiKeyId),
        ['keys', 'security'],
        'Could not revoke the key.',
      );
    },
    [mutate],
  );

  const setApiKeyExpiry = React.useCallback(
    async (apiKeyId: string, expiresInDays: number | null) => {
      await mutate(
        () => adminService.setApiKeyExpiry(apiKeyId, expiresInDays),
        ['keys', 'security'],
        'Could not change the expiry.',
      );
    },
    [mutate],
  );

  const terminateSession = React.useCallback(
    async (sessionId: string) => {
      await mutate(
        () => adminService.terminateSession(sessionId),
        ['sessions', 'security'],
        'Could not terminate the session.',
      );
    },
    [mutate],
  );

  const acknowledgeSecurityEvent = React.useCallback(
    async (eventId: string) => {
      await mutate(
        () => adminService.acknowledgeSecurityEvent(eventId),
        ['security'],
        'Could not acknowledge the event.',
      );
    },
    [mutate],
  );

  const updateSetting = React.useCallback(
    async (key: string, value: string) => {
      await mutate(
        () => adminService.updateSetting(key, value),
        ['settings'],
        'Could not save that setting.',
      );
    },
    [mutate],
  );

  /** Server-side audit filtering, so the range is applied to every row, not a page of them. */
  const queryAudit = React.useCallback(async (query: AuditQuery) => {
    const response = await adminService.auditLogs(query);
    setAuditLogs(response.auditLogs);
    setAuditResources(response.resources ?? auditResources);
  }, [auditResources]);

  const exportAudit = React.useCallback(async (query: AuditQuery) => {
    const blob = await adminService.exportAuditCsv(query);
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = `audit-${new Date().toISOString().slice(0, 10)}.csv`;
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
    // Revoking immediately can cancel the download in some browsers.
    setTimeout(() => URL.revokeObjectURL(url), 2000);
  }, []);

  /* -------------------------------------------------------------- search */

  const filteredUsers = React.useMemo(() => {
    const keyword = search.trim().toLowerCase();
    if (!keyword) return users;

    return users.filter((user) =>
      [
        user.firstName,
        user.lastName,
        `${user.firstName} ${user.lastName}`,
        user.email,
        user.status,
        user.organizationName ?? '',
        ...user.roleIds,
      ]
        .join(' ')
        .toLowerCase()
        .includes(keyword),
    );
  }, [users, search]);

  return {
    dashboard,
    securityDashboard,
    users,
    filteredUsers,
    organizations,
    tenants,
    roles,
    permissions,
    apiKeys,
    sessions,
    loginHistory,
    auditLogs,
    auditResources,
    securityEvents,
    settings,
    license,
    health,
    loading,
    saving,
    error,
    degraded,
    search,
    setSearch,
    refresh,
    createUser,
    updateUser,
    deleteUser,
    setUserStatus,
    resetPassword,
    bulkUsers,
    assignRoles,
    createRole,
    updateRole,
    deleteRole,
    setRolePermissions,
    createApiKey,
    rotateApiKey,
    revokeApiKey,
    setApiKeyExpiry,
    terminateSession,
    acknowledgeSecurityEvent,
    updateSetting,
    queryAudit,
    exportAudit,
  };
}

export default useAdmin;
