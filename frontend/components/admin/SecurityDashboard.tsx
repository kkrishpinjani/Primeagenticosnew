'use client';

/**
 * Security operations console: posture, events and active sessions.
 *
 * Where the platform cannot observe a control the panel says so rather than
 * showing a reassuring zero. MFA has no provider integrated, so it renders as
 * "not assessed" instead of "0 users un-enrolled" — a green tick nobody
 * verified is worse than an honest gap.
 *
 * The per-attempt sign-in record lives in the Audit panel, alongside the rest
 * of the "who did what, when" history; what stays here is the failed-login
 * *count*, which is a posture indicator rather than a log.
 */

import * as React from 'react';
import {
  Alert,
  Box,
  Button,
  Chip,
  Divider,
  Grid,
  LinearProgress,
  Paper,
  Skeleton,
  Stack,
  Tab,
  Tabs,
  Tooltip,
  Typography,
} from '@mui/material';
import CheckCircleIcon from '@mui/icons-material/CheckCircle';
import ComputerIcon from '@mui/icons-material/Computer';
import ErrorOutlineIcon from '@mui/icons-material/ErrorOutline';
import HelpOutlineIcon from '@mui/icons-material/HelpOutline';
import LogoutIcon from '@mui/icons-material/Logout';
import SecurityIcon from '@mui/icons-material/Security';
import ShieldIcon from '@mui/icons-material/ShieldOutlined';
import WarningAmberIcon from '@mui/icons-material/WarningAmber';
import { motion } from 'framer-motion';
import { useSnackbar } from 'notistack';

import AdminTable, { Cell, HeadCell, Row } from '@/components/admin/AdminTable';
import ConfirmDialog from '@/components/common/ConfirmDialog';
import PanelCard from '@/components/common/PanelCard';
import { EmptyState } from '@/components/common/StateViews';
import { MONO_STACK } from '@/theme/theme';
import type {
  ComplianceStatus,
  SecurityDashboard as SecurityDashboardModel,
  SecurityEvent,
  SecuritySeverity,
  UserSession,
} from '@/types/admin';

const SEVERITY_COLOR: Record<SecuritySeverity, 'info' | 'success' | 'warning' | 'error'> = {
  Info: 'info',
  Low: 'success',
  Medium: 'warning',
  High: 'error',
  Critical: 'error',
};

const COMPLIANCE_COLOR: Record<ComplianceStatus, 'success' | 'warning' | 'error' | 'default'> = {
  Met: 'success',
  Partial: 'warning',
  Unmet: 'error',
  'Not assessed': 'default',
};

function relative(iso?: string | null): string {
  if (!iso) return 'never';
  const mins = Math.round((Date.now() - new Date(iso).getTime()) / 60000);
  if (mins < 1) return 'just now';
  if (mins < 60) return `${mins}m ago`;
  if (mins < 1440) return `${Math.round(mins / 60)}h ago`;
  return `${Math.round(mins / 1440)}d ago`;
}

function Kpi({
  label,
  value,
  tone,
  hint,
  index,
}: {
  label: string;
  value: number;
  tone: 'primary' | 'success' | 'warning' | 'error';
  hint: string;
  index: number;
}) {
  return (
    <Paper
      component={motion.div}
      initial={{ opacity: 0, y: 14 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.35, delay: index * 0.05 }}
      variant="outlined"
      sx={{ p: 2, height: '100%', position: 'relative', overflow: 'hidden' }}
    >
      <Box
        sx={(t) => ({
          position: 'absolute',
          inset: '0 0 auto 0',
          height: 3,
          background: `linear-gradient(90deg, rgba(${t.vars.palette[tone].mainChannel} / 1), rgba(${t.vars.palette[tone].mainChannel} / 0))`,
        })}
      />
      <Typography variant="caption" sx={{ color: 'text.secondary', fontWeight: 600 }}>
        {label}
      </Typography>
      <Typography variant="h4" sx={{ fontWeight: 750, mt: 0.5, letterSpacing: '-0.02em' }}>
        {value}
      </Typography>
      <Typography variant="caption" sx={{ color: 'text.disabled' }}>
        {hint}
      </Typography>
    </Paper>
  );
}

interface Props {
  dashboard: SecurityDashboardModel | null;
  events: SecurityEvent[];
  sessions: UserSession[];
  loading: boolean;
  saving: boolean;
  onAcknowledge: (eventId: string) => Promise<void>;
  onTerminateSession: (sessionId: string) => Promise<void>;
}

export default function SecurityDashboard({
  dashboard,
  events,
  sessions,
  loading,
  saving,
  onAcknowledge,
  onTerminateSession,
}: Props) {
  const { enqueueSnackbar } = useSnackbar();
  const [tab, setTab] = React.useState(0);
  const [confirmKill, setConfirmKill] = React.useState<UserSession | null>(null);

  const open = events.filter((e) => !e.acknowledged);
  const activeSessions = sessions.filter((s) => s.active);

  const acknowledge = async (event: SecurityEvent) => {
    try {
      await onAcknowledge(event.eventId);
      enqueueSnackbar('Event acknowledged', { variant: 'success' });
    } catch (err) {
      enqueueSnackbar(err instanceof Error ? err.message : 'Could not acknowledge', {
        variant: 'error',
      });
    }
  };

  if (loading) {
    return (
      <Stack spacing={2}>
        <Grid container spacing={2}>
          {[0, 1, 2, 3].map((i) => (
            <Grid key={i} size={{ xs: 6, md: 3 }}>
              <Skeleton variant="rounded" height={104} />
            </Grid>
          ))}
        </Grid>
        <Skeleton variant="rounded" height={320} />
      </Stack>
    );
  }

  return (
    <Stack spacing={2.5}>
      {/* Posture */}
      <Grid container spacing={2}>
        <Grid size={{ xs: 6, md: 3 }}>
          <Kpi
            index={0}
            label="Active users"
            value={dashboard?.activeUsers ?? 0}
            tone="primary"
            hint="accounts able to sign in"
          />
        </Grid>
        <Grid size={{ xs: 6, md: 3 }}>
          <Kpi
            index={1}
            label="Active sessions"
            value={dashboard?.activeSessions ?? 0}
            tone="success"
            hint="live server-side sessions"
          />
        </Grid>
        <Grid size={{ xs: 6, md: 3 }}>
          <Kpi
            index={2}
            label="Failed logins (24h)"
            value={dashboard?.failedLogins24h ?? 0}
            tone="warning"
            hint="rejected attempts"
          />
        </Grid>
        <Grid size={{ xs: 6, md: 3 }}>
          <Kpi
            index={3}
            label="Critical alerts"
            value={dashboard?.criticalAlerts ?? 0}
            tone="error"
            hint="unacknowledged, high or critical"
          />
        </Grid>
        <Grid size={{ xs: 6, md: 3 }}>
          <Kpi
            index={4}
            label="API key health"
            value={dashboard?.apiKeys ?? 0}
            // Amber only when something actually needs rotating, so the tile
            // is not permanently warning-coloured on a healthy install.
            tone={(dashboard?.expiringKeys ?? 0) > 0 ? 'warning' : 'primary'}
            hint={
              (dashboard?.expiringKeys ?? 0) > 0
                ? `${dashboard?.expiringKeys} expiring within 14 days`
                : 'live keys, none expiring soon'
            }
          />
        </Grid>
        <Grid size={{ xs: 6, md: 3 }}>
          <Kpi
            index={5}
            label="Suspicious activity"
            value={dashboard?.suspiciousActivities ?? 0}
            tone={(dashboard?.suspiciousActivities ?? 0) > 0 ? 'error' : 'success'}
            hint="open threat-category events"
          />
        </Grid>
      </Grid>

      {(dashboard?.expiringKeys ?? 0) > 0 && (
        <Alert severity="warning">
          {dashboard?.expiringKeys} API key{dashboard?.expiringKeys === 1 ? '' : 's'} expiring
          within 14 days. Rotate {dashboard?.expiringKeys === 1 ? 'it' : 'them'} from the API Keys
          panel.
        </Alert>
      )}

      <PanelCard
        title="Security Operations"
        subtitle={`${open.length} open event${open.length === 1 ? '' : 's'} · ${activeSessions.length} active session${activeSessions.length === 1 ? '' : 's'}`}
        flush
      >
        <Tabs
          value={tab}
          onChange={(_, v) => setTab(v)}
          variant="scrollable"
          scrollButtons="auto"
          sx={{ px: 1 }}
        >
          <Tab icon={<SecurityIcon />} iconPosition="start" label={`Events (${open.length})`} />
          <Tab
            icon={<ComputerIcon />}
            iconPosition="start"
            label={`Sessions (${activeSessions.length})`}
          />
          <Tab icon={<ShieldIcon />} iconPosition="start" label="Posture" />
        </Tabs>
        <Divider />

        {/* Events */}
        {tab === 0 &&
          (events.length === 0 ? (
            <EmptyState
              icon={CheckCircleIcon}
              title="No security events"
              description="Nothing has been detected. Events appear here as they are raised."
              dense
            />
          ) : (
            <Stack divider={<Divider />}>
              {events.map((event) => (
                <Stack
                  key={event.eventId}
                  direction={{ xs: 'column', sm: 'row' }}
                  spacing={1.5}
                  alignItems={{ xs: 'stretch', sm: 'center' }}
                  sx={{ p: 2, opacity: event.acknowledged ? 0.55 : 1 }}
                >
                  <Box sx={{ flex: 1, minWidth: 0 }}>
                    <Stack direction="row" spacing={1} alignItems="center" flexWrap="wrap" useFlexGap>
                      <Typography variant="body2" sx={{ fontWeight: 700 }}>
                        {event.title}
                      </Typography>
                      <Chip
                        size="small"
                        color={SEVERITY_COLOR[event.severity]}
                        label={event.severity}
                        icon={
                          event.severity === 'High' || event.severity === 'Critical' ? (
                            <ErrorOutlineIcon />
                          ) : (
                            <WarningAmberIcon />
                          )
                        }
                      />
                      <Chip size="small" variant="outlined" label={event.category} />
                    </Stack>
                    <Typography variant="body2" sx={{ color: 'text.secondary', mt: 0.5 }}>
                      {event.description}
                    </Typography>
                    <Typography variant="caption" sx={{ color: 'text.disabled' }}>
                      {relative(event.createdAt)}
                      {event.acknowledged && event.acknowledgedBy
                        ? ` · acknowledged by ${event.acknowledgedBy}`
                        : ''}
                    </Typography>
                  </Box>

                  {!event.acknowledged && (
                    <Button
                      size="small"
                      startIcon={<CheckCircleIcon />}
                      disabled={saving}
                      onClick={() => void acknowledge(event)}
                      sx={{ flexShrink: 0 }}
                    >
                      Acknowledge
                    </Button>
                  )}
                </Stack>
              ))}
            </Stack>
          ))}

        {/* Sessions */}
        {tab === 1 &&
          (sessions.length === 0 ? (
            <EmptyState
              icon={ComputerIcon}
              title="No sessions recorded"
              description="Sessions appear here once someone signs in."
              dense
            />
          ) : (
            <AdminTable
              minWidth={860}
              head={
                <>
                  <HeadCell>User</HeadCell>
                  <HeadCell>Device</HeadCell>
                  <HeadCell>IP address</HeadCell>
                  <HeadCell>Location</HeadCell>
                  <HeadCell>Started</HeadCell>
                  <HeadCell>Status</HeadCell>
                  <HeadCell align="right">Actions</HeadCell>
                </>
              }
            >
              {sessions.map((session) => (
                <Row key={session.sessionId}>
                  <Cell bold>{session.userEmail || '—'}</Cell>
                  <Cell>
                    <Stack>
                      <Typography variant="body2">{session.device}</Typography>
                      <Typography variant="caption" sx={{ color: 'text.disabled' }}>
                        {session.browser}
                      </Typography>
                    </Stack>
                  </Cell>
                  <Cell nowrap>
                    <Typography variant="caption" sx={{ fontFamily: MONO_STACK }}>
                      {session.ipAddress || '—'}
                    </Typography>
                  </Cell>
                  <Cell>
                    {session.location ?? (
                      <Tooltip title="No geo-IP provider is configured, so location is not resolved">
                        <Typography variant="caption" sx={{ color: 'text.disabled' }}>
                          not resolved
                        </Typography>
                      </Tooltip>
                    )}
                  </Cell>
                  <Cell nowrap>{relative(session.createdAt)}</Cell>
                  <Cell>
                    <Chip
                      size="small"
                      color={session.active ? 'success' : 'default'}
                      label={session.active ? 'Active' : 'Ended'}
                    />
                  </Cell>
                  <Cell align="right">
                    {session.active && (
                      <Button
                        size="small"
                        color="error"
                        startIcon={<LogoutIcon />}
                        disabled={saving}
                        onClick={() => setConfirmKill(session)}
                      >
                        Terminate
                      </Button>
                    )}
                  </Cell>
                </Row>
              ))}
            </AdminTable>
          ))}

        {/* Posture */}
        {tab === 2 && (
          <Stack spacing={3} sx={{ p: 2 }}>
            <Box>
              <Typography variant="subtitle2" sx={{ fontWeight: 700, mb: 1.5 }}>
                Recommendations
              </Typography>
              <Stack spacing={1}>
                {(dashboard?.recommendations ?? []).map((rec) => (
                  <Paper key={rec.id} variant="outlined" sx={{ p: 1.75 }}>
                    <Stack direction="row" spacing={1.5} alignItems="flex-start">
                      <Box sx={{ pt: 0.25 }}>
                        {!rec.assessed ? (
                          <HelpOutlineIcon sx={{ fontSize: 20, color: 'text.disabled' }} />
                        ) : rec.passing ? (
                          <CheckCircleIcon sx={{ fontSize: 20, color: 'success.main' }} />
                        ) : (
                          <WarningAmberIcon sx={{ fontSize: 20, color: 'warning.main' }} />
                        )}
                      </Box>
                      <Box sx={{ flex: 1, minWidth: 0 }}>
                        <Stack direction="row" spacing={1} alignItems="center" flexWrap="wrap" useFlexGap>
                          <Typography variant="body2" sx={{ fontWeight: 650 }}>
                            {rec.title}
                          </Typography>
                          {!rec.assessed ? (
                            <Chip size="small" label="not assessed" sx={{ height: 18 }} />
                          ) : (
                            <Chip
                              size="small"
                              color={rec.passing ? 'success' : SEVERITY_COLOR[rec.severity]}
                              label={rec.passing ? 'passing' : rec.severity.toLowerCase()}
                              sx={{ height: 18 }}
                            />
                          )}
                        </Stack>
                        <Typography variant="caption" sx={{ color: 'text.secondary' }}>
                          {rec.detail}
                        </Typography>
                      </Box>
                    </Stack>
                  </Paper>
                ))}
              </Stack>
            </Box>

            <Box>
              <Stack direction="row" spacing={1} alignItems="center" sx={{ mb: 1.5 }}>
                <Typography variant="subtitle2" sx={{ fontWeight: 700 }}>
                  Multi-factor authentication
                </Typography>
                <Chip
                  size="small"
                  label={dashboard?.mfaEnabled ? 'enabled' : 'no provider integrated'}
                  color={dashboard?.mfaEnabled ? 'success' : 'default'}
                  sx={{ height: 18 }}
                />
              </Stack>
              {dashboard?.mfaEnabled ? (
                <Stack spacing={0.5}>
                  <LinearProgress
                    variant="determinate"
                    value={
                      dashboard.activeUsers > 0
                        ? (dashboard.mfaEnrolledUsers / dashboard.activeUsers) * 100
                        : 0
                    }
                    sx={{ height: 8, borderRadius: 1 }}
                  />
                  <Typography variant="caption" sx={{ color: 'text.secondary' }}>
                    {dashboard.mfaEnrolledUsers} of {dashboard.activeUsers} users enrolled
                  </Typography>
                </Stack>
              ) : (
                <Alert severity="info" sx={{ py: 0.5 }}>
                  Enrolment cannot be reported until an MFA provider is configured. No figure is
                  shown rather than an assumed zero.
                </Alert>
              )}
            </Box>

            <Box>
              <Typography variant="subtitle2" sx={{ fontWeight: 700, mb: 1.5 }}>
                Compliance indicators
              </Typography>
              <Stack spacing={1}>
                {(dashboard?.compliance ?? []).map((item) => (
                  <Stack
                    key={item.control}
                    direction={{ xs: 'column', sm: 'row' }}
                    spacing={1}
                    alignItems={{ xs: 'flex-start', sm: 'center' }}
                    sx={(t) => ({
                      px: 1.75,
                      py: 1.25,
                      borderRadius: 2,
                      border: 1,
                      borderColor: t.vars.palette.divider,
                    })}
                  >
                    <Box sx={{ flex: 1, minWidth: 0 }}>
                      <Typography variant="body2" sx={{ fontWeight: 600 }}>
                        {item.control}
                      </Typography>
                      <Typography variant="caption" sx={{ color: 'text.disabled' }}>
                        {item.detail}
                      </Typography>
                    </Box>
                    <Chip
                      size="small"
                      color={COMPLIANCE_COLOR[item.status]}
                      label={item.status}
                      sx={{ flexShrink: 0 }}
                    />
                  </Stack>
                ))}
              </Stack>
              <Typography variant="caption" sx={{ color: 'text.disabled', display: 'block', mt: 1.5 }}>
                Engineering indicators derived from what the platform can observe — not a
                certification or an audit opinion.
              </Typography>
            </Box>
          </Stack>
        )}

      </PanelCard>

      <ConfirmDialog
        open={Boolean(confirmKill)}
        title="Terminate this session?"
        message={`${confirmKill?.userEmail || 'This user'} will be signed out immediately on ${confirmKill?.device}. Their token stops working at once.`}
        confirmLabel="Terminate"
        destructive
        onCancel={() => setConfirmKill(null)}
        onConfirm={async () => {
          if (!confirmKill) return;
          try {
            await onTerminateSession(confirmKill.sessionId);
            enqueueSnackbar('Session terminated', { variant: 'info' });
          } catch (err) {
            enqueueSnackbar(err instanceof Error ? err.message : 'Termination failed', {
              variant: 'error',
            });
          } finally {
            setConfirmKill(null);
          }
        }}
      />
    </Stack>
  );
}
