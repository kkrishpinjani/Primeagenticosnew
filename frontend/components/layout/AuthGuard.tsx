'use client';

import * as React from 'react';
import { useRouter } from 'next/navigation';
import { Box, LinearProgress, Stack, Typography } from '@mui/material';

import Logo from '@/components/common/Logo';
import { useAuth } from '@/hooks/useAuth';

/**
 * Client-side gate for the authenticated shell.
 *
 * Auth state lives in localStorage (Zustand persist), so the check can only
 * run after rehydration — until then we show a branded splash rather than
 * flashing either the app or the login screen.
 */
export default function AuthGuard({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const { isAuthenticated, hydrated } = useAuth();

  React.useEffect(() => {
    if (hydrated && !isAuthenticated) {
      router.replace('/login');
    }
  }, [hydrated, isAuthenticated, router]);

  if (!hydrated || !isAuthenticated) {
    return (
      <Stack
        alignItems="center"
        justifyContent="center"
        spacing={3}
        sx={{ minHeight: '100vh', bgcolor: 'background.default' }}
      >
        <Logo size={52} animated />
        <Box sx={{ width: 190 }}>
          <LinearProgress />
        </Box>
        <Typography variant="caption" color="text.secondary">
          Restoring your session…
        </Typography>
      </Stack>
    );
  }

  return <>{children}</>;
}
