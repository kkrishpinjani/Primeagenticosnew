'use client';

import { get, patch, post } from '@/services/api';
import type { User } from '@/types/auth';
import type {
  AdminOverview,
  AdminUser,
  ApiKeyRow,
  AuditRow,
  Listing,
  ListingKind,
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
