'use client';

import * as React from 'react';
import { AppRouterCacheProvider } from '@mui/material-nextjs/v15-appRouter';
import { CssBaseline, GlobalStyles } from '@mui/material';
import { ThemeProvider } from '@mui/material/styles';
import { SnackbarProvider } from 'notistack';

import { theme } from '@/theme/theme';
import { useUIStore } from '@/store/uiStore';

export default function AppProviders({ children }: { children: React.ReactNode }) {
  // Only the sidebar preference is persisted by us; colour scheme is owned by
  // MUI (see InitColorSchemeScript in the root layout). skipHydration keeps the
  // server and first client render identical.
  React.useEffect(() => {
    void useUIStore.persist.rehydrate();
  }, []);

  return (
    <AppRouterCacheProvider options={{ key: 'mui' }}>
      <ThemeProvider theme={theme} defaultMode="light" disableTransitionOnChange>
        <CssBaseline />
        <GlobalStyles
          styles={{
            'html, body': { height: '100%' },
          }}
        />
        <SnackbarProvider
          maxSnack={3}
          autoHideDuration={3500}
          anchorOrigin={{ vertical: 'bottom', horizontal: 'right' }}
          preventDuplicate
        >
          {children}
        </SnackbarProvider>
      </ThemeProvider>
    </AppRouterCacheProvider>
  );
}
