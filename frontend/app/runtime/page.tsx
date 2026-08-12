'use client';

import * as React from 'react';
import {
  Box,
  Button,
  Card,
  CardContent,
  Chip,
  Divider,
  FormControlLabel,
  Grid,
  InputAdornment,
  LinearProgress,
  MenuItem,
  Skeleton,
  Stack,
  Switch,
  Tab,
  Tabs,
  TextField,
  Tooltip,
  Typography,
} from '@mui/material';
import RefreshIcon from '@mui/icons-material/Refresh';
import SearchIcon from '@mui/icons-material/Search';
import SpeedIcon from '@mui/icons-material/Speed';
import { motion } from 'framer-motion';
import { useSnackbar } from 'notistack';

import PageHeader from '@/components/common/PageHeader';
import { EmptyState, ErrorState } from '@/components/common/StateViews';
import AppShell from '@/components/layout/AppShell';
import AlertCenter from '@/components/runtime/AlertCenter';
import EventStream from '@/components/runtime/EventStream';
import ExecutionInspector from '@/components/runtime/ExecutionInspector';
import MetricsDashboard from '@/components/runtime/MetricsDashboard';
import {
  STATUS_TONE,
  formatDuration,
  relativeTime,
} from '@/components/runtime/runtimeMeta';
import { useEventStream } from '@/hooks/useEventStream';
import { useRuntime } from '@/hooks/useRuntime';
import { MONO_STACK } from '@/theme/theme';
import { isTerminal, type RuntimeEvent, type RuntimeStatus } from '@/types/runtime';

type RuntimeTab = 'overview' | 'executions' | 'events' | 'alerts';

const STATUSES: (RuntimeStatus | 'All')[] = [
  'All',
  'Running',
  'AwaitingApproval',
  'Paused',
  'Completed',
  'Failed',
  'Cancelled',
];

function RuntimeContent() {
  const { enqueueSnackbar } = useSnackbar();
  const r = useRuntime();

  // Reuse the platform socket rather than opening a second connection; it
  // already carries every event the bus publishes.
  const stream = useEventStream(true);

  const [tab, setTab] = React.useState<RuntimeTab>('overview');
  const [busy, setBusy] = React.useState(false);

  /**
   * Live socket events, shaped like runtime events and merged ahead of the
   * REST backlog so the feed keeps moving between refreshes.
   */
  const liveEvents = React.useMemo<RuntimeEvent[]>(() => {
    const severityOf: Record<string, RuntimeEvent['severity']> = {
      info: 'Info',
      success: 'Info',
      warning: 'Warning',
      error: 'Error',
    };
    const socket = stream.events.map((e) => ({
      eventId: `evt-${e.seq}`,
      executionId: (e.meta?.runId as string) ?? null,
      timestamp: e.at,
      type: e.channel,
      source: e.source,
      severity: severityOf[e.level] ?? 'Info',
      message: e.message,
      payload: e.meta ?? {},
    }));

    const seen = new Set(socket.map((e) => e.eventId));
    return [...r.events.filter((e) => !seen.has(e.eventId)), ...socket];
  }, [r.events, stream.events]);

  const act = async (
    label: string,
    fn: () => Promise<void>,
    success: string,
  ) => {
    setBusy(true);
    try {
      await fn();
      enqueueSnackbar(success, { variant: 'success' });
    } catch (err) {
      enqueueSnackbar(err instanceof Error ? err.message : `${label} failed`, {
        variant: 'error',
      });
    } finally {
      setBusy(false);
    }
  };

  const health = r.health;
  const healthTone =
    health?.status === 'ok' ? 'success' : health?.status === 'critical' ? 'error' : 'warning';

  if (r.error && !r.dashboard) {
    return (
      <Card>
        <CardContent>
          <ErrorState description={r.error} onRetry={r.refresh} />
        </CardContent>
      </Card>
    );
  }

  return (
    <Stack spacing={3}>
      <PageHeader
        title="Runtime Operations"
        subtitle="Live execution state, events, traces and operational alerts"
        actions={
          <Stack direction="row" spacing={1.5} alignItems="center">
            <FormControlLabel
              control={
                <Switch
                  size="small"
                  checked={r.autoRefresh}
                  onChange={(e) => r.setAutoRefresh(e.target.checked)}
                />
              }
              label={<Typography variant="body2">Auto</Typography>}
            />
            <Button
              variant="outlined"
              startIcon={<RefreshIcon />}
              onClick={r.refresh}
              disabled={r.refreshing}
            >
              {r.refreshing ? 'Refreshing…' : 'Refresh'}
            </Button>
          </Stack>
        }
      />

      {/* Health strip */}
      <Card>
        <CardContent sx={{ py: 1.5 }}>
          <Stack direction="row" spacing={1} alignItems="center" flexWrap="wrap" useFlexGap>
            <Chip
              size="small"
              color={healthTone}
              icon={<SpeedIcon />}
              label={`Runtime ${health?.status ?? 'unknown'}`}
            />
            <Chip
              size="small"
              variant="outlined"
              label={`${health?.openExecutions ?? 0} open execution(s)`}
            />
            <Chip
              size="small"
              variant="outlined"
              color={health?.unacknowledgedAlerts ? 'warning' : undefined}
              label={`${health?.unacknowledgedAlerts ?? 0} open alert(s)`}
            />
            <Box sx={{ flex: 1 }} />
            <Chip
              size="small"
              variant="outlined"
              color={
                stream.status === 'live'
                  ? 'success'
                  : stream.status === 'connecting'
                    ? 'warning'
                    : 'error'
              }
              label={stream.status === 'live' ? 'Event feed live' : `Feed ${stream.status}`}
            />
          </Stack>
        </CardContent>
      </Card>

      <Card>
        <Tabs
          value={tab}
          onChange={(_, v) => setTab(v as RuntimeTab)}
          variant="scrollable"
          scrollButtons="auto"
          sx={{ px: 1 }}
        >
          <Tab value="overview" label="Overview" />
          <Tab value="executions" label={`Executions (${r.executions.length})`} />
          <Tab value="events" label="Event stream" />
          <Tab value="alerts" label={`Alerts (${r.alerts.length})`} />
        </Tabs>
      </Card>

      {tab === 'overview' && (
        <>
          <MetricsDashboard metrics={r.metrics} loading={r.loading} />

          <Grid container spacing={2.5}>
            <Grid size={{ xs: 12, lg: 7 }}>
              <Card sx={{ height: '100%' }}>
                <CardContent>
                  <Typography variant="h6" sx={{ mb: 1.5 }}>
                    Active executions
                  </Typography>
                  <Divider sx={{ mb: 1.5 }} />
                  {r.loading ? (
                    <Stack spacing={1}>
                      {Array.from({ length: 3 }).map((_, i) => (
                        <Skeleton key={i} variant="rounded" height={56} />
                      ))}
                    </Stack>
                  ) : (r.dashboard?.activeExecutions.length ?? 0) === 0 ? (
                    <EmptyState
                      dense
                      title="Nothing running"
                      description="Executions appear here while they are in flight."
                    />
                  ) : (
                    <Stack spacing={1}>
                      {r.dashboard?.activeExecutions.map((e) => (
                        <Box
                          key={e.executionId}
                          onClick={() => void r.loadExecution(e.executionId)}
                          sx={(t) => ({
                            px: 1.5,
                            py: 1,
                            border: 1,
                            borderColor: t.vars.palette.divider,
                            borderRadius: 2,
                            cursor: 'pointer',
                            '&:hover': { borderColor: t.vars.palette.primary.main },
                          })}
                        >
                          <Stack direction="row" spacing={1} alignItems="center">
                            <Typography variant="body2" sx={{ fontWeight: 650, flex: 1 }} noWrap>
                              {e.workflowName}
                            </Typography>
                            <Chip
                              size="small"
                              color={
                                STATUS_TONE[e.status] === 'default'
                                  ? undefined
                                  : STATUS_TONE[e.status]
                              }
                              label={e.status}
                            />
                          </Stack>
                          <LinearProgress
                            variant="determinate"
                            value={e.progress * 100}
                            sx={{ mt: 1 }}
                          />
                          <Typography
                            variant="caption"
                            sx={{ color: 'text.disabled', mt: 0.5, display: 'block' }}
                          >
                            {relativeTime(e.startedAt)} · {e.stepCount} step(s)
                          </Typography>
                        </Box>
                      ))}
                    </Stack>
                  )}
                </CardContent>
              </Card>
            </Grid>

            <Grid size={{ xs: 12, lg: 5 }}>
              <Card sx={{ height: '100%' }}>
                <CardContent sx={{ height: '100%' }}>
                  <Typography variant="h6" sx={{ mb: 1.5 }}>
                    Live events
                  </Typography>
                  <Divider sx={{ mb: 1.5 }} />
                  <EventStream events={liveEvents} status={stream.status} height={320} />
                </CardContent>
              </Card>
            </Grid>
          </Grid>
        </>
      )}

      {tab === 'executions' && (
        <>
          <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1.5}>
            <TextField
              fullWidth
              value={r.search}
              onChange={(e) => r.setSearch(e.target.value)}
              placeholder="Search by workflow, id, trigger or status…"
              slotProps={{
                input: {
                  startAdornment: (
                    <InputAdornment position="start">
                      <SearchIcon sx={{ fontSize: 19, color: 'text.disabled' }} />
                    </InputAdornment>
                  ),
                },
              }}
            />
            <TextField
              select
              label="Status"
              value={r.statusFilter}
              onChange={(e) => r.setStatusFilter(e.target.value as RuntimeStatus | 'All')}
              sx={{ minWidth: 190 }}
            >
              {STATUSES.map((s) => (
                <MenuItem key={s} value={s}>
                  {s}
                </MenuItem>
              ))}
            </TextField>
          </Stack>

          {r.loading ? (
            <Stack spacing={1.5}>
              {Array.from({ length: 5 }).map((_, i) => (
                <Skeleton key={i} variant="rounded" height={78} />
              ))}
            </Stack>
          ) : r.filteredExecutions.length === 0 ? (
            <Card>
              <CardContent>
                <EmptyState
                  title="No executions match"
                  description="Adjust the filters, or run a workflow from the Workflow Studio."
                  action={
                    r.search || r.statusFilter !== 'All'
                      ? {
                          label: 'Clear filters',
                          onClick: () => {
                            r.setSearch('');
                            r.setStatusFilter('All');
                          },
                        }
                      : undefined
                  }
                />
              </CardContent>
            </Card>
          ) : (
            <Stack spacing={1.25}>
              {r.filteredExecutions.map((e, i) => (
                <Card
                  key={e.executionId}
                  component={motion.div}
                  initial={{ opacity: 0, y: 8 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ duration: 0.25, delay: Math.min(i * 0.03, 0.2) }}
                  onClick={() => void r.loadExecution(e.executionId)}
                  sx={{ cursor: 'pointer', '&:hover': { borderColor: 'primary.main' } }}
                >
                  <CardContent sx={{ p: 2 }}>
                    <Stack direction="row" spacing={1.5} alignItems="center">
                      <Box sx={{ flex: 1, minWidth: 0 }}>
                        <Stack direction="row" spacing={1} alignItems="center" flexWrap="wrap" useFlexGap>
                          <Typography variant="body2" sx={{ fontWeight: 650 }}>
                            {e.workflowName}
                          </Typography>
                          <Chip
                            size="small"
                            color={
                              STATUS_TONE[e.status] === 'default'
                                ? undefined
                                : STATUS_TONE[e.status]
                            }
                            variant="outlined"
                            label={e.status}
                          />
                          <Chip size="small" variant="outlined" label={e.triggerType} />
                          {e.failedSteps > 0 && (
                            <Chip size="small" color="error" variant="outlined" label={`${e.failedSteps} failed`} />
                          )}
                        </Stack>
                        <Stack direction="row" spacing={1.5} sx={{ mt: 0.5 }} flexWrap="wrap" useFlexGap>
                          <Typography variant="caption" sx={{ color: 'text.disabled', fontFamily: MONO_STACK }}>
                            {e.executionId}
                          </Typography>
                          <Typography variant="caption" sx={{ color: 'text.disabled' }}>
                            {relativeTime(e.startedAt)}
                          </Typography>
                          <Typography variant="caption" sx={{ color: 'text.disabled' }}>
                            {formatDuration(e.durationMs)}
                          </Typography>
                        </Stack>
                      </Box>

                      {!isTerminal(e.status) && (
                        <Box sx={{ width: 90, flexShrink: 0 }}>
                          <LinearProgress variant="determinate" value={e.progress * 100} />
                        </Box>
                      )}

                      <Tooltip title="Inspect">
                        <Button size="small" variant="outlined" sx={{ flexShrink: 0 }}>
                          Inspect
                        </Button>
                      </Tooltip>
                    </Stack>
                  </CardContent>
                </Card>
              ))}
            </Stack>
          )}
        </>
      )}

      {tab === 'events' && (
        <Card>
          <CardContent>
            <EventStream
              events={liveEvents}
              status={stream.status}
              height={560}
              onSelectExecution={(id) => void r.loadExecution(id)}
            />
          </CardContent>
        </Card>
      )}

      {tab === 'alerts' && (
        <AlertCenter
          alerts={r.alerts}
          loading={r.loading}
          showAcknowledged={r.showAcknowledged}
          onShowAcknowledgedChange={r.setShowAcknowledged}
          onAcknowledge={(id) =>
            act('Acknowledge', () => r.acknowledgeAlert(id), 'Alert acknowledged')
          }
          onOpenExecution={(id) => void r.loadExecution(id)}
        />
      )}

      <ExecutionInspector
        open={Boolean(r.selectedId)}
        inspection={r.selected}
        loading={r.inspecting}
        busy={busy}
        onClose={r.clearSelection}
        onCancel={(id) =>
          act('Cancel', () => r.cancelExecution(id), 'Execution cancelled')
        }
        onRetry={(id) => act('Retry', () => r.retryExecution(id), 'Retry started')}
      />
    </Stack>
  );
}

export default function RuntimeOperationsPage() {
  return (
    <AppShell>
      <RuntimeContent />
    </AppShell>
  );
}
