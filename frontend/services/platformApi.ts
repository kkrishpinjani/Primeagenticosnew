'use client';

import { get, patch, post, put, remove } from '@/services/api';
import type { User } from '@/types/auth';
import type {
  AdminOverview,
  AdminUser,
  ApiKeyRow,
  AuditRow,
  Listing,
  ListingKind,
  MCPServer,
  MCPServerFormData,
  MCPToolDescriptor,
} from '@/types/platform';

export const marketplaceApi = {
  list: (kind?: ListingKind | 'all', q?: string) =>
    get<{ listings: Listing[]; counts: Record<string, number> }>('/marketplace', {
      ...(kind && kind !== 'all' ? { kind } : {}),
      ...(q ? { q } : {}),
    }),
  install: (listingId: string) =>
    post<{ listingId: string; created: string; name: string; message: string }>(
      `/marketplace/${listingId}/install`,
    ),
  publish: (kind: ListingKind, sourceId: string, summary: string) =>
    post<Listing>('/marketplace/publish', { kind, sourceId, summary }),
};

export const adminApi = {
  overview: () => get<AdminOverview>('/admin/overview'),
  audit: () => get<AuditRow[]>('/admin/audit'),
  createUser: (payload: {
    email: string;
    fullName: string;
    password: string;
    role: string;
    jobTitle?: string;
  }) => post<AdminUser>('/admin/users', payload),
  updateUser: (
    id: number,
    payload: { fullName?: string; jobTitle?: string; role?: string; isActive?: boolean },
  ) => patch<AdminUser>(`/admin/users/${id}`, payload),
  createKey: (name: string, scopes: string[]) =>
    post<{ key: ApiKeyRow; secret: string }>('/admin/api-keys', { name, scopes }),
  revokeKey: (keyId: string) => post<ApiKeyRow>(`/admin/api-keys/${keyId}/revoke`),
};

export const settingsApi = {
  updateProfile: (fullName: string, jobTitle: string) =>
    patch<User>('/settings/profile', { fullName, jobTitle }),
  changePassword: (currentPassword: string, newPassword: string) =>
    post<{ success: boolean; message: string }>('/settings/password', {
      currentPassword,
      newPassword,
    }),
};

export const mcpApi = {
  list: async () => (await get<{ servers: MCPServer[] }>('/mcp/servers')).servers,
  create: (data: MCPServerFormData) => post<MCPServer>('/mcp/servers', data),
  update: (serverId: string, data: MCPServerFormData) =>
    put<MCPServer>(`/mcp/servers/${serverId}`, data),
  remove: (serverId: string) => remove<void>(`/mcp/servers/${serverId}`),

  /** Ask the server what it offers and mirror those tools into the catalogue. */
  discover: (serverId: string) =>
    post<{ server: MCPServer; tools: MCPToolDescriptor[] }>(
      `/mcp/servers/${serverId}/discover`,
    ),
  health: (serverId: string) =>
    get<{ available: boolean; latencyMs?: number; error?: string }>(
      `/mcp/servers/${serverId}/health`,
    ),
  call: (serverId: string, tool: string, args: Record<string, unknown> = {}) =>
    post<{ success: boolean; output: unknown; durationMs: number }>(
      `/mcp/servers/${serverId}/call`,
      { tool, arguments: args },
    ),
};
