'use client';

import { create } from 'zustand';
import { persist } from 'zustand/middleware';

import type { TokenPair, User } from '@/types/auth';

interface AuthState {
  user: User | null;
  accessToken: string | null;
  refreshToken: string | null;
  /** False until the persisted store has rehydrated from localStorage. */
  hydrated: boolean;

  setSession: (tokens: TokenPair) => void;
  setTokens: (accessToken: string, refreshToken: string) => void;
  clearSession: () => void;
  setHydrated: () => void;
}

export const useAuthStore = create<AuthState>()(
  persist(
    (set) => ({
      user: null,
      accessToken: null,
      refreshToken: null,
      hydrated: false,

      setSession: (tokens) =>
        set({
          user: tokens.user,
          accessToken: tokens.accessToken,
          refreshToken: tokens.refreshToken,
        }),

      setTokens: (accessToken, refreshToken) => set({ accessToken, refreshToken }),

      clearSession: () => set({ user: null, accessToken: null, refreshToken: null }),

      setHydrated: () => set({ hydrated: true }),
    }),
    {
      name: 'primeagenticos.auth',
      partialize: (s) => ({
        user: s.user,
        accessToken: s.accessToken,
        refreshToken: s.refreshToken,
      }),
      onRehydrateStorage: () => (state) => state?.setHydrated(),
    },
  ),
);

/**
 * Non-reactive token access for the Axios interceptors, which run outside
 * React and must not subscribe to the store.
 */
export const authTokens = {
  get access() {
    return useAuthStore.getState().accessToken;
  },
  get refresh() {
    return useAuthStore.getState().refreshToken;
  },
};
