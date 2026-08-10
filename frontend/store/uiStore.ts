'use client';

import { create } from 'zustand';
import { persist } from 'zustand/middleware';

/**
 * Local UI preferences.
 *
 * Colour scheme is deliberately NOT here — MUI owns it via `useColorScheme()`
 * and InitColorSchemeScript, which handles persistence and pre-paint together.
 */
interface UIState {
  sidebarCollapsed: boolean;
  hydrated: boolean;

  toggleSidebar: () => void;
  setHydrated: () => void;
}

export const useUIStore = create<UIState>()(
  persist(
    (set) => ({
      sidebarCollapsed: false,
      hydrated: false,

      toggleSidebar: () => set((s) => ({ sidebarCollapsed: !s.sidebarCollapsed })),
      setHydrated: () => set({ hydrated: true }),
    }),
    {
      name: 'primeagenticos.ui',
      partialize: (s) => ({ sidebarCollapsed: s.sidebarCollapsed }),
      onRehydrateStorage: () => (state) => state?.setHydrated(),
      // Rehydrating during render would diverge from the server markup;
      // AppProviders pulls the stored value in an effect instead.
      skipHydration: true,
    },
  ),
);
