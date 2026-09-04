'use client';

import * as React from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import {
  Box,
  Chip,
  Drawer,
  List,
  ListItemButton,
  ListItemIcon,
  ListItemText,
  Stack,
  Tooltip,
  Typography,
} from '@mui/material';
import OpenInNewIcon from '@mui/icons-material/OpenInNew';
import { motion } from 'framer-motion';

import Logo from '@/components/common/Logo';
import {
  NAV_SECTIONS,
  SIDEBAR_WIDTH,
  SIDEBAR_WIDTH_COLLAPSED,
  type NavItem,
} from '@/config/navigation';
import { dashboardApi } from '@/services/dashboardApi';
import type { SystemServices } from '@/types/dashboard';

interface SideNavProps {
  mobileOpen: boolean;
  collapsed: boolean;
  onClose: () => void;
}

function NavRow({
  item,
  active,
  collapsed,
  onNavigate,
}: {
  item: NavItem;
  active: boolean;
  collapsed: boolean;
  onNavigate: () => void;
}) {
  const Icon = item.icon;

  const linkProps = item.external
    ? { component: 'a' as const, href: item.href, target: '_blank', rel: 'noopener noreferrer' }
    : { component: Link, href: item.href };

  const row = (
    <ListItemButton
      {...linkProps}
      onClick={onNavigate}
      sx={(t) => ({
        position: 'relative',
        mx: collapsed ? 1 : 1.25,
        my: 0.25,
        px: collapsed ? 1.25 : 1.5,
        py: 1,
        justifyContent: collapsed ? 'center' : 'flex-start',
        color: active ? t.vars.palette.primary.main : t.vars.palette.text.secondary,
        bgcolor: active ? t.vars.palette.agentic.primarySoft : 'transparent',
        '&:hover': {
          bgcolor: active
            ? `rgba(${t.vars.palette.primary.mainChannel} / 0.16)`
            : t.vars.palette.agentic.surfaceHover,
          color: active ? t.vars.palette.primary.main : t.vars.palette.text.primary,
        },
      })}
    >
      {active && (
        // Shared layoutId slides the indicator between rows on navigation.
        <Box
          component={motion.span}
          layoutId="nav-active-indicator"
          transition={{ type: 'spring', stiffness: 480, damping: 38 }}
          sx={{
            position: 'absolute',
            left: 0,
            top: 8,
            bottom: 8,
            width: 3,
            borderRadius: 3,
            bgcolor: 'primary.main',
          }}
        />
      )}

      <ListItemIcon sx={{ minWidth: collapsed ? 0 : 34, color: 'inherit' }}>
        <Icon sx={{ fontSize: 20 }} />
      </ListItemIcon>

      {!collapsed && (
        <>
          <ListItemText
            primary={item.label}
            primaryTypographyProps={{
              fontSize: '0.875rem',
              fontWeight: active ? 650 : 500,
              noWrap: true,
            }}
          />
          {item.external && (
            <OpenInNewIcon sx={{ fontSize: 14, color: 'text.disabled', flexShrink: 0 }} />
          )}
          {item.soon && (
            <Chip
              label="soon"
              size="small"
              sx={(t) => ({
                height: 18,
                fontSize: '0.625rem',
                fontWeight: 600,
                color: t.vars.palette.text.disabled,
                bgcolor: `rgba(${t.vars.palette.text.primaryChannel} / 0.06)`,
              })}
            />
          )}
          {item.badge != null && (
            <Chip label={item.badge} size="small" color="warning" sx={{ height: 19 }} />
          )}
        </>
      )}
    </ListItemButton>
  );

  return collapsed ? (
    <Tooltip title={item.label} placement="right">
      <span>{row}</span>
    </Tooltip>
  ) : (
    row
  );
}

function DrawerBody({ collapsed, onNavigate }: { collapsed: boolean; onNavigate: () => void }) {
  const pathname = usePathname();
  const [health, setHealth] = React.useState<SystemServices | null>(null);
  const [probeFailed, setProbeFailed] = React.useState(false);

  React.useEffect(() => {
    let cancelled = false;
    const probe = async () => {
      try {
        const next = await dashboardApi.services();
        if (!cancelled) {
          setHealth(next);
          setProbeFailed(false);
        }
      } catch {
        if (!cancelled) setProbeFailed(true);
      }
    };
    probe();
    const timer = setInterval(probe, 30000);
    return () => {
      cancelled = true;
      clearInterval(timer);
    };
  }, []);

  const isActive = (href: string) =>
    href === '/' ? pathname === '/' : pathname.startsWith(href);

  const down = health?.services.filter((s) => !s.healthy) ?? [];
  const statusTone = probeFailed || down.length ? 'error' : health ? 'success' : 'warning';
  const statusLabel = probeFailed
    ? 'Backend unreachable'
    : !health
      ? 'Checking services…'
      : down.length
        ? `${down.length} service${down.length > 1 ? 's' : ''} down`
        : 'All systems operational';
  const statusDetail = probeFailed
    ? 'Cannot reach the API'
    : !health
      ? 'Probing dependencies'
      : down.length
        ? down.map((s) => s.name).join(', ')
        : `Runtime v${health.version} · ${health.healthy} services healthy`;

  return (
    <Stack sx={{ height: '100%' }}>
      <Box
        sx={{
          height: 64,
          display: 'flex',
          alignItems: 'center',
          justifyContent: collapsed ? 'center' : 'flex-start',
          px: collapsed ? 0 : 2.5,
          borderBottom: 1,
          borderColor: 'divider',
          flexShrink: 0,
        }}
      >
        <Logo showWordmark={!collapsed} size={collapsed ? 30 : 34} />
      </Box>

      <Box sx={{ flex: 1, overflowY: 'auto', overflowX: 'hidden', py: 1.5 }}>
        {NAV_SECTIONS.map((section) => (
          <Box key={section.heading} sx={{ mb: 1 }}>
            {!collapsed && (
              <Typography
                variant="overline"
                sx={{ px: 2.75, color: 'text.disabled', fontSize: '0.625rem' }}
              >
                {section.heading}
              </Typography>
            )}
            {collapsed && (
              <Box sx={{ mx: 2, my: 1.25, borderTop: 1, borderColor: 'divider' }} />
            )}
            <List disablePadding>
              {section.items.map((item) => (
                <NavRow
                  key={item.href}
                  item={item}
                  active={isActive(item.href)}
                  collapsed={collapsed}
                  onNavigate={onNavigate}
                />
              ))}
            </List>
          </Box>
        ))}
      </Box>

      {!collapsed && (
        <Box sx={{ p: 2, borderTop: 1, borderColor: 'divider', flexShrink: 0 }}>
          <Box
            sx={(t) => ({
              p: 1.5,
              borderRadius: 2.5,
              background: `linear-gradient(135deg, rgba(${t.vars.palette.primary.mainChannel} / 0.12), rgba(${t.vars.palette.secondary.mainChannel} / 0.1))`,
              border: 1,
              borderColor: `rgba(${t.vars.palette.primary.mainChannel} / 0.18)`,
            })}
          >
            <Stack direction="row" spacing={1} alignItems="center" sx={{ mb: 0.5 }}>
              <Box
                component={motion.span}
                animate={{ opacity: [1, 0.35, 1] }}
                transition={{ duration: 2, repeat: Infinity, ease: 'easeInOut' }}
                sx={{ width: 7, height: 7, borderRadius: '50%', bgcolor: `${statusTone}.main` }}
              />
              <Typography variant="caption" sx={{ fontWeight: 700 }}>
                {statusLabel}
              </Typography>
            </Stack>
            <Typography variant="caption" sx={{ color: 'text.secondary', fontSize: '0.6875rem' }}>
              {statusDetail}
            </Typography>
          </Box>
        </Box>
      )}
    </Stack>
  );
}

export default function SideNav({ mobileOpen, collapsed, onClose }: SideNavProps) {
  const width = collapsed ? SIDEBAR_WIDTH_COLLAPSED : SIDEBAR_WIDTH;

  return (
    <>
      {/* Mobile: temporary overlay drawer, always full width */}
      <Drawer
        variant="temporary"
        open={mobileOpen}
        onClose={onClose}
        ModalProps={{ keepMounted: true }}
        sx={{
          display: { xs: 'block', lg: 'none' },
          '& .MuiDrawer-paper': { width: SIDEBAR_WIDTH, boxSizing: 'border-box' },
        }}
      >
        <DrawerBody collapsed={false} onNavigate={onClose} />
      </Drawer>

      {/* Desktop: permanent, collapsible */}
      <Drawer
        variant="permanent"
        open
        sx={{
          display: { xs: 'none', lg: 'block' },
          width,
          flexShrink: 0,
          transition: (t) => t.transitions.create('width', { duration: 220 }),
          '& .MuiDrawer-paper': {
            width,
            boxSizing: 'border-box',
            overflowX: 'hidden',
            transition: (t) => t.transitions.create('width', { duration: 220 }),
          },
        }}
      >
        <DrawerBody collapsed={collapsed} onNavigate={() => {}} />
      </Drawer>
    </>
  );
}
