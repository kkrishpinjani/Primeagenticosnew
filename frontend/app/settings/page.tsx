'use client';

import * as React from 'react';
import {
  Alert,
  Box,
  Button,
  Card,
  CardContent,
  Chip,
  Divider,
  Grid,
  Stack,
  Switch,
  TextField,
  ToggleButton,
  ToggleButtonGroup,
  Typography,
} from '@mui/material';
import CheckCircleIcon from '@mui/icons-material/CheckCircle';
import DarkModeIcon from '@mui/icons-material/DarkModeOutlined';
import ErrorOutlineIcon from '@mui/icons-material/ErrorOutline';
import LightModeIcon from '@mui/icons-material/LightModeOutlined';
import { useColorScheme } from '@mui/material/styles';
import { useSnackbar } from 'notistack';

import PageHeader from '@/components/common/PageHeader';
import AppShell from '@/components/layout/AppShell';
import { useAuth } from '@/hooks/useAuth';
import { useVizMode } from '@/hooks/useVizMode';
import { MONO_STACK } from '@/theme/theme';
import { llmApi } from '@/services/runtimeApi';
import { settingsApi } from '@/services/platformApi';
import { useAuthStore } from '@/store/authStore';
import { useUIStore } from '@/store/uiStore';
import type { IntegrationStatus } from '@/types/platform';

function SettingsContent() {
  const { enqueueSnackbar } = useSnackbar();
  const { user } = useAuth();
  const { setMode } = useColorScheme();
  const { mode, mounted } = useVizMode();
  const collapsed = useUIStore((s) => s.sidebarCollapsed);
  const toggleSidebar = useUIStore((s) => s.toggleSidebar);

  const [fullName, setFullName] = React.useState(user?.fullName ?? '');
  const [jobTitle, setJobTitle] = React.useState(user?.jobTitle ?? '');
  const [savingProfile, setSavingProfile] = React.useState(false);

  const [current, setCurrent] = React.useState('');
  const [next, setNext] = React.useState('');
  const [savingPassword, setSavingPassword] = React.useState(false);

  const [integrations, setIntegrations] = React.useState<IntegrationStatus[]>([]);
  const [llm, setLlm] = React.useState<{ available: boolean; models: string[]; baseUrl: string } | null>(null);

  React.useEffect(() => {
    llmApi.integrations().then((r) => setIntegrations(r.integrations)).catch(() => setIntegrations([]));
    llmApi
      .health()
      .then((h) => setLlm({ available: h.available, models: h.models, baseUrl: h.baseUrl }))
      .catch(() => setLlm(null));
  }, []);

  const saveProfile = async () => {
    setSavingProfile(true);
    try {
      const updated = await settingsApi.updateProfile(fullName.trim(), jobTitle.trim());
      // Keep the top bar in sync without a reload.
      useAuthStore.setState({ user: updated });
      enqueueSnackbar('Profile updated', { variant: 'success' });
    } catch (err) {
      enqueueSnackbar(err instanceof Error ? err.message : 'Update failed', { variant: 'error' });
    } finally {
      setSavingProfile(false);
    }
  };

  const savePassword = async () => {
    setSavingPassword(true);
    try {
      const res = await settingsApi.changePassword(current, next);
      enqueueSnackbar(res.message, { variant: res.success ? 'success' : 'error' });
      if (res.success) {
        setCurrent('');
        setNext('');
      }
    } catch (err) {
      enqueueSnackbar(err instanceof Error ? err.message : 'Change failed', { variant: 'error' });
    } finally {
      setSavingPassword(false);
    }
  };

  return (
    <Stack spacing={3}>
      <PageHeader title="Settings" subtitle="Your profile, appearance and platform connections" />

      <Grid container spacing={2.5}>
        {/* Profile */}
        <Grid size={{ xs: 12, lg: 6 }}>
          <Card sx={{ height: '100%' }}>
            <CardContent>
              <Typography variant="h6" sx={{ mb: 2 }}>
                Profile
              </Typography>
              <Stack spacing={2}>
                <TextField label="Full name" value={fullName}
                           onChange={(e) => setFullName(e.target.value)} />
                <TextField label="Job title" value={jobTitle}
                           onChange={(e) => setJobTitle(e.target.value)} />
                <TextField label="Email" value={user?.email ?? ''} disabled
                           helperText="Contact an administrator to change your email" />
                <Stack direction="row" spacing={1} alignItems="center">
                  <Chip size="small" color="primary" label={user?.role ?? '—'} sx={{ textTransform: 'capitalize' }} />
                  {user?.organization && (
                    <Chip size="small" variant="outlined" label={user.organization.name} />
                  )}
                </Stack>
                <Box>
                  <Button onClick={saveProfile}
                          disabled={savingProfile || fullName.trim().length < 2}>
                    Save profile
                  </Button>
                </Box>
              </Stack>
            </CardContent>
          </Card>
        </Grid>

        {/* Appearance */}
        <Grid size={{ xs: 12, lg: 6 }}>
          <Card sx={{ height: '100%' }}>
            <CardContent>
              <Typography variant="h6" sx={{ mb: 2 }}>
                Appearance
              </Typography>
              <Stack spacing={2.5}>
                <Box>
                  <Typography variant="body2" sx={{ mb: 1 }}>
                    Colour mode
                  </Typography>
                  <ToggleButtonGroup
                    exclusive
                    value={mounted ? mode : 'light'}
                    onChange={(_, v) => v && setMode(v)}
                  >
                    <ToggleButton value="light" sx={{ px: 3 }}>
                      <LightModeIcon sx={{ mr: 1, fontSize: 18 }} /> Light
                    </ToggleButton>
                    <ToggleButton value="dark" sx={{ px: 3 }}>
                      <DarkModeIcon sx={{ mr: 1, fontSize: 18 }} /> Dark
                    </ToggleButton>
                  </ToggleButtonGroup>
                  <Typography variant="caption" sx={{ color: 'text.disabled', display: 'block', mt: 1 }}>
                    Persisted per browser and applied before first paint, so there is no flash.
                  </Typography>
                </Box>
                <Divider />
                <Stack direction="row" alignItems="center" justifyContent="space-between">
                  <Box>
                    <Typography variant="body2">Collapse the sidebar</Typography>
                    <Typography variant="caption" sx={{ color: 'text.disabled' }}>
                      More canvas room for the Workflow Studio
                    </Typography>
                  </Box>
                  <Switch checked={collapsed} onChange={toggleSidebar} />
                </Stack>
              </Stack>
            </CardContent>
          </Card>
        </Grid>

        {/* Password */}
        <Grid size={{ xs: 12, lg: 6 }}>
          <Card sx={{ height: '100%' }}>
            <CardContent>
              <Typography variant="h6" sx={{ mb: 2 }}>
                Password
              </Typography>
              <Stack spacing={2}>
                <TextField label="Current password" type="password" value={current}
                           onChange={(e) => setCurrent(e.target.value)} />
                <TextField label="New password" type="password" value={next}
                           helperText="Minimum 8 characters"
                           onChange={(e) => setNext(e.target.value)} />
                <Box>
                  <Button onClick={savePassword}
                          disabled={savingPassword || !current || next.length < 8}>
                    Change password
                  </Button>
                </Box>
              </Stack>
            </CardContent>
          </Card>
        </Grid>

        {/* Runtime + integrations */}
        <Grid size={{ xs: 12, lg: 6 }}>
          <Card sx={{ height: '100%' }}>
            <CardContent>
              <Typography variant="h6" sx={{ mb: 2 }}>
                Runtime & connections
              </Typography>

              {llm && (
                <Alert
                  severity={llm.available ? 'success' : 'error'}
                  sx={{ mb: 2 }}
                  icon={llm.available ? <CheckCircleIcon /> : <ErrorOutlineIcon />}
                >
                  {llm.available
                    ? `Local model server at ${llm.baseUrl} — ${llm.models.length} model(s) available.`
                    : `Model server unreachable at ${llm.baseUrl}. Agents cannot run.`}
                </Alert>
              )}

              <Stack spacing={1.25}>
                {integrations.map((item) => (
                  <Stack
                    key={item.name}
                    direction="row"
                    alignItems="flex-start"
                    spacing={1.5}
                    sx={(t) => ({
                      p: 1.5,
                      borderRadius: 2,
                      border: 1,
                      borderColor: t.vars.palette.divider,
                    })}
                  >
                    <Box
                      sx={(t) => ({
                        width: 8, height: 8, borderRadius: '50%', mt: 0.75, flexShrink: 0,
                        bgcolor: item.configured
                          ? t.vars.palette.agentic.success
                          : t.vars.palette.agentic.idle,
                      })}
                    />
                    <Box sx={{ minWidth: 0, flex: 1 }}>
                      <Typography variant="body2" sx={{ fontWeight: 650, textTransform: 'uppercase' }}>
                        {item.name}
                      </Typography>
                      <Typography variant="caption" sx={{ color: 'text.secondary' }}>
                        {item.detail}
                      </Typography>
                    </Box>
                    <Chip
                      size="small"
                      color={item.configured ? 'success' : 'default'}
                      variant="outlined"
                      label={item.configured ? 'configured' : 'not configured'}
                    />
                  </Stack>
                ))}
              </Stack>

              <Typography variant="caption" sx={{ color: 'text.disabled', display: 'block', mt: 2 }}>
                Unconfigured connections report their required environment variable rather than
                simulating a result. Set them in{' '}
                <Box component="span" sx={{ fontFamily: MONO_STACK }}>backend/.env</Box> and restart.
              </Typography>
            </CardContent>
          </Card>
        </Grid>
      </Grid>
    </Stack>
  );
}

export default function SettingsPage() {
  return (
    <AppShell>
      <SettingsContent />
    </AppShell>
  );
}
