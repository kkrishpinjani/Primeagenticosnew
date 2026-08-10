'use client';

import * as React from 'react';
import { useRouter } from 'next/navigation';
import {
  AppBar,
  Avatar,
  Badge,
  Box,
  Chip,
  Divider,
  IconButton,
  InputBase,
  ListItemIcon,
  Menu,
  MenuItem,
  Stack,
  Toolbar,
  Tooltip,
  Typography,
  useMediaQuery,
} from '@mui/material';
import { useColorScheme, useTheme } from '@mui/material/styles';
import DarkModeIcon from '@mui/icons-material/DarkModeOutlined';
import LightModeIcon from '@mui/icons-material/LightModeOutlined';
import LogoutIcon from '@mui/icons-material/Logout';
import MenuIcon from '@mui/icons-material/Menu';
import MenuOpenIcon from '@mui/icons-material/MenuOpen';
import NotificationsIcon from '@mui/icons-material/NotificationsNoneOutlined';
import PersonIcon from '@mui/icons-material/PersonOutline';
import SearchIcon from '@mui/icons-material/Search';
import SettingsIcon from '@mui/icons-material/SettingsOutlined';
import { AnimatePresence, motion } from 'framer-motion';
import { useSnackbar } from 'notistack';

import { useAuth } from '@/hooks/useAuth';
import { useVizMode } from '@/hooks/useVizMode';
import { useUIStore } from '@/store/uiStore';

function initials(name: string): string {
  return name
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase() ?? '')
    .join('');
}

export default function TopBar({ onMenuClick }: { onMenuClick: () => void }) {
  const theme = useTheme();
  const router = useRouter();
  const { enqueueSnackbar } = useSnackbar();
  const isDesktop = useMediaQuery(theme.breakpoints.up('lg'));

  const { user, logout } = useAuth();
  const { setMode } = useColorScheme();
  // Resolved mode, and whether it is safe to render mode-dependent output yet.
  const { mode, mounted } = useVizMode();
  const collapsed = useUIStore((s) => s.sidebarCollapsed);
  const toggleSidebar = useUIStore((s) => s.toggleSidebar);

  const toggleMode = () => setMode(mode === 'light' ? 'dark' : 'light');

  const [anchorEl, setAnchorEl] = React.useState<null | HTMLElement>(null);

  const handleLogout = async () => {
    setAnchorEl(null);
    await logout();
    enqueueSnackbar('Signed out', { variant: 'success' });
    router.replace('/login');
  };

  const notImplemented = (what: string) => {
    setAnchorEl(null);
    enqueueSnackbar(`${what} arrives in a later phase`, { variant: 'info' });
  };

  return (
    <AppBar
      position="sticky"
      sx={(t) => ({
        bgcolor: `rgba(${t.vars.palette.background.defaultChannel} / 0.82)`,
        color: t.vars.palette.text.primary,
      })}
    >
      <Toolbar sx={{ gap: 1, minHeight: { xs: 64, sm: 64 }, px: { xs: 1.5, sm: 2.5 } }}>
        <IconButton
          onClick={isDesktop ? toggleSidebar : onMenuClick}
          aria-label={isDesktop ? 'Collapse navigation' : 'Open navigation'}
          sx={{ color: 'text.secondary' }}
        >
          {isDesktop && !collapsed ? <MenuOpenIcon /> : <MenuIcon />}
        </IconButton>

        {/* Command-bar style search */}
        <Box
          onClick={() => notImplemented('Global search')}
          sx={(t) => ({
            display: { xs: 'none', md: 'flex' },
            alignItems: 'center',
            gap: 1,
            px: 1.5,
            height: 38,
            width: { md: 260, lg: 340 },
            borderRadius: 2.5,
            cursor: 'pointer',
            border: 1,
            borderColor: t.vars.palette.divider,
            bgcolor: `rgba(${t.vars.palette.text.primaryChannel} / 0.03)`,
            transition: 'border-color .2s, background-color .2s',
            '&:hover': { borderColor: t.vars.palette.primary.main },
          })}
        >
          <SearchIcon sx={{ fontSize: 18, color: 'text.disabled' }} />
          <InputBase
            readOnly
            placeholder="Search agents, workflows, approvals…"
            sx={{ flex: 1, fontSize: '0.8125rem', pointerEvents: 'none' }}
          />
          <Chip
            label="⌘K"
            size="small"
            sx={{ height: 20, fontSize: '0.6875rem', color: 'text.disabled' }}
          />
        </Box>

        <Box sx={{ flexGrow: 1 }} />

        <Chip
          size="small"
          label={
            <Stack direction="row" spacing={0.75} alignItems="center">
              <Box
                component={motion.span}
                animate={{ opacity: [1, 0.3, 1] }}
                transition={{ duration: 2, repeat: Infinity }}
                sx={{ width: 6, height: 6, borderRadius: '50%', bgcolor: 'success.main' }}
              />
              <span>Live</span>
            </Stack>
          }
          sx={(t) => ({
            display: { xs: 'none', sm: 'flex' },
            color: t.vars.palette.success.main,
            bgcolor: `rgba(${t.vars.palette.success.mainChannel} / 0.12)`,
          })}
        />

        <Tooltip title={mode === 'light' ? 'Switch to dark mode' : 'Switch to light mode'}>
          <IconButton
            onClick={toggleMode}
            aria-label="Toggle colour mode"
            sx={{ color: 'text.secondary' }}
          >
            <AnimatePresence mode="wait" initial={false}>
              <Box
                key={mounted ? mode : 'light'}
                component={motion.span}
                initial={{ rotate: -90, opacity: 0, scale: 0.6 }}
                animate={{ rotate: 0, opacity: 1, scale: 1 }}
                exit={{ rotate: 90, opacity: 0, scale: 0.6 }}
                transition={{ duration: 0.22 }}
                sx={{ display: 'flex' }}
              >
                {mode === 'light' ? <DarkModeIcon /> : <LightModeIcon />}
              </Box>
            </AnimatePresence>
          </IconButton>
        </Tooltip>

        <Tooltip title="Notifications">
          <IconButton onClick={() => notImplemented('Notifications')} sx={{ color: 'text.secondary' }}>
            <Badge badgeContent={5} color="error" sx={{ '& .MuiBadge-badge': { fontSize: '0.625rem', height: 16, minWidth: 16 } }}>
              <NotificationsIcon />
            </Badge>
          </IconButton>
        </Tooltip>

        <Divider orientation="vertical" flexItem sx={{ mx: 0.5, my: 1.75 }} />

        <Box
          onClick={(e) => setAnchorEl(e.currentTarget)}
          sx={{
            display: 'flex',
            alignItems: 'center',
            gap: 1.25,
            pl: 0.5,
            pr: { xs: 0.5, sm: 1 },
            py: 0.5,
            borderRadius: 2.5,
            cursor: 'pointer',
            '&:hover': { bgcolor: (t) => t.vars.palette.agentic.surfaceHover },
          }}
        >
          <Avatar
            sx={{
              width: 34,
              height: 34,
              fontSize: '0.8125rem',
              fontWeight: 700,
              background: 'linear-gradient(135deg,#6366F1,#8B5CF6)',
            }}
          >
            {user ? initials(user.fullName) : '?'}
          </Avatar>
          <Box sx={{ display: { xs: 'none', sm: 'block' }, lineHeight: 1.2 }}>
            <Typography variant="body2" sx={{ fontWeight: 650 }} noWrap>
              {user?.fullName ?? 'Signed out'}
            </Typography>
            <Typography variant="caption" sx={{ color: 'text.secondary', textTransform: 'capitalize' }}>
              {user?.role ?? '—'}
            </Typography>
          </Box>
        </Box>

        <Menu
          anchorEl={anchorEl}
          open={Boolean(anchorEl)}
          onClose={() => setAnchorEl(null)}
          anchorOrigin={{ vertical: 'bottom', horizontal: 'right' }}
          transformOrigin={{ vertical: 'top', horizontal: 'right' }}
          slotProps={{ paper: { sx: { width: 244 } } }}
        >
          <Box sx={{ px: 2, py: 1.5 }}>
            <Typography variant="body2" sx={{ fontWeight: 700 }} noWrap>
              {user?.fullName}
            </Typography>
            <Typography variant="caption" color="text.secondary" noWrap sx={{ display: 'block' }}>
              {user?.email}
            </Typography>
            {user?.organization && (
              <Chip
                label={user.organization.name}
                size="small"
                color="primary"
                variant="outlined"
                sx={{ mt: 1 }}
              />
            )}
          </Box>
          <Divider />
          <MenuItem onClick={() => notImplemented('Profile')} sx={{ mt: 0.5 }}>
            <ListItemIcon><PersonIcon fontSize="small" /></ListItemIcon>
            Profile
          </MenuItem>
          <MenuItem onClick={() => notImplemented('Settings')}>
            <ListItemIcon><SettingsIcon fontSize="small" /></ListItemIcon>
            Settings
          </MenuItem>
          <Divider sx={{ my: 0.5 }} />
          <MenuItem onClick={handleLogout} sx={{ color: 'error.main', mb: 0.5 }}>
            <ListItemIcon><LogoutIcon fontSize="small" color="error" /></ListItemIcon>
            Sign out
          </MenuItem>
        </Menu>
      </Toolbar>
    </AppBar>
  );
}
