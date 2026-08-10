'use client';

import * as React from 'react';
import { usePathname } from 'next/navigation';
import { Box } from '@mui/material';
import { AnimatePresence, motion } from 'framer-motion';

import AuthGuard from '@/components/layout/AuthGuard';
import SideNav from '@/components/layout/SideNav';
import TopBar from '@/components/layout/TopBar';
import { useUIStore } from '@/store/uiStore';

export default function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const [mobileOpen, setMobileOpen] = React.useState(false);
  const collapsed = useUIStore((s) => s.sidebarCollapsed);

  return (
    <AuthGuard>
      <Box sx={{ display: 'flex', minHeight: '100vh', bgcolor: 'background.default' }}>
        <SideNav
          mobileOpen={mobileOpen}
          collapsed={collapsed}
          onClose={() => setMobileOpen(false)}
        />

        <Box sx={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column' }}>
          <TopBar onMenuClick={() => setMobileOpen((o) => !o)} />

          <Box component="main" sx={{ flex: 1, p: { xs: 2, sm: 3, lg: 4 } }}>
            <AnimatePresence mode="wait">
              <motion.div
                key={pathname}
                initial={{ opacity: 0, y: 12 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -8 }}
                transition={{ duration: 0.28, ease: [0.22, 1, 0.36, 1] }}
              >
                {children}
              </motion.div>
            </AnimatePresence>
          </Box>
        </Box>
      </Box>
    </AuthGuard>
  );
}
