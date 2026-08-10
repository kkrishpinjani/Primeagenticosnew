'use client';

import * as React from 'react';

import { authApi } from '@/services/authApi';
import { useAuthStore } from '@/store/authStore';
import type { LoginCredentials } from '@/types/auth';

export function useAuth() {
  const user = useAuthStore((s) => s.user);
  const accessToken = useAuthStore((s) => s.accessToken);
  const hydrated = useAuthStore((s) => s.hydrated);
  const setSession = useAuthStore((s) => s.setSession);
  const clearSession = useAuthStore((s) => s.clearSession);

  const login = React.useCallback(
    async (credentials: LoginCredentials) => {
      const tokens = await authApi.login(credentials);
      setSession(tokens);
      return tokens.user;
    },
    [setSession],
  );

  const logout = React.useCallback(async () => {
    try {
      await authApi.logout();
    } catch {
      // Logout is best-effort: the tokens are cleared locally regardless.
    }
    clearSession();
  }, [clearSession]);

  return {
    user,
    isAuthenticated: Boolean(accessToken && user),
    hydrated,
    login,
    logout,
  };
}
