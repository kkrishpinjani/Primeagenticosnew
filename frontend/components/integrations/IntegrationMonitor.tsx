'use client';

/**
 * Integration operations dashboard (Sprint 7, file 10/10).
 *
 * Connector health, sync jobs, last synchronisation, failure rate, latency, API
 * quota, webhook failures, OAuth token status and MCP server availability, in
 * one operational view.
 *
 * The distinction the panel keeps visible: **reading is free, probing is not.**
 * Loading the hub shows what the last evaluation found; "Probe now" is the
 * explicit action that goes out to the network and re-measures every
 * integration. Availability is a running tally across probes, not a restatement
 * of the most recent one — which is why a row can read 96% while its last check
 * failed, and that is the honest picture.
 */

import * as React from 'react';
import {
  Box,
  Button,
  Card,
  Chip,
  Divider,
  Grid,
  LinearProgress,
  Skeleton,
  Stack,
  Tooltip,
  Typography,
} from '@mui/material';
import CheckCircleIcon from '@mui/icons-material/CheckCircleOutline';
import ErrorIcon from '@mui/icons-material/ErrorOutline';
import HubIcon from '@mui/icons-material/Hub';
import MonitorHeartIcon from '@mui/icons-material/MonitorHeart';
import SpeedIcon from '@mui/icons-material/Speed';
import SyncIcon from '@mui/icons-material/Sync';
import WarningIcon from '@mui/icons-material/WarningAmber';
import WebhookIcon from '@mui/icons-material/Webhook';

import AdminTable, { Cell, HeadCell, Row } from '@/components/admin/AdminTable';
import PanelCard from '@/components/common/PanelCard';
import { EmptyState } from '@/components/common/StateViews';
import {
  formatDuration,
  formatExact,
  formatWhen,
  StatusPill,
  toneFor,
} from '@/components/integrations/shared';
import { MONO_STACK } from '@/theme/theme';
import type {
  IntegrationDashboard,
  IntegrationHealth,
  IntegrationQuota,
  SyncJob,
  SyncStatistics,
} from '@/types/integration';

interface IntegrationMonitorProps {
  dashboard: IntegrationDashboard | null;
  health: IntegrationHealth[];
  syncJobs: SyncJob[];
  syncStatistics: SyncStatistics | null;
  quota: IntegrationQuota[];
  loading: boolean;
  probing: boolean;
  onProbe: () => Promise<void>;
  onRunDueSyncs: () => Promise<void>;
}

function KpiCard({
  label,
  value,
  sub,
  icon: Icon,
  tone,
  loading,
}: {
  label: string;
  value: string | number;
  sub: string;
  icon: typeof HubIcon;
  tone: 'primary' | 'success' | 'warning' | 'error' | 'info' | 'secondary';
  loading: boolean;
}) {
  return (
    <Card sx={{ p: 2, height: '100%', position: 'relative', overflow: 'hidden' }}>
      <Box
        sx={(t) => ({
          position: 'absolute',
          inset: '0 0 auto 0',
          height: 3,
          background: `linear-gradient(90deg, rgba(${t.vars.palette[tone].mainChannel} / 1), rgba(${t.vars.palette[tone].mainChannel} / 0))`,
        })}
      />
      <Stack direction="row" justifyContent="space-between" alignItems="flex-start">
        <Typography variant="caption" sx={{ color: 'text.secondary', fontWeight: 600 }}>
          {label}
        </Typography>
        <Box
          sx={(t) => ({
            width: 30,
            height: 30,
            borderRadius: 1.5,
            display: 'grid',
            placeItems: 'center',
            color: t.vars.palette[tone].main,
            bgcolor: `rgba(${t.vars.palette[tone].mainChannel} / 0.1)`,
          })}
        >
          <Icon sx={{ fontSize: 17 }} />
        </Box>
      </Stack>
      {loading ? (
        <Skeleton variant="text" width={64} height={40} sx={{ mt: 0.5 }} />
      ) : (
        <Typography variant="h4" sx={{ fontWeight: 750, mt: 0.5, letterSpacing: '-0.02em' }}>
          {value}
        </Typography>
      )}
      <Typography variant="caption" sx={{ color: 'text.disabled' }}>
        {sub}
      </Typography>
    </Card>
  );
}

function HealthCard({ item }: { item: IntegrationHealth }) {
  const tone = toneFor(item.status);

  return (
    <Box
      sx={(t) => ({
        p: 1.75,
        height: '100%',
        borderRadius: 2,
        border: 1,
        borderColor: `color-mix(in srgb, ${t.vars.palette.agentic[tone]} 30%, transparent)`,
        bgcolor: `color-mix(in srgb, ${t.vars.palette.agentic[tone]} 5%, transparent)`,
      })}
    >
      <Stack spacing={1.25}>
        <Stack direction="row" justifyContent="space-between" alignItems="center" spacing={1}>
          <Box sx={{ minWidth: 0 }}>
            <Typography variant="body2" sx={{ fontWeight: 650 }} noWrap>
              {item.label || item.integrationId}
            </Typography>
            <Typography variant="caption" sx={{ color: 'text.disabled' }}>
              {item.kind}
            </Typography>
          </Box>
          <StatusPill status={item.status} />
        </Stack>

        <Stack direction="row" spacing={0.75} flexWrap="wrap" useFlexGap>
          <Chip
            size="small"
            variant="outlined"
            icon={<SpeedIcon sx={{ fontSize: 14 }} />}
            label={item.latencyMs ? `${item.latencyMs} ms` : 'n/a'}
            sx={{ height: 22 }}
          />
          <Chip
            size="small"
            variant="outlined"
            label={`${item.availabilityPercent.toFixed(1)}%`}
            sx={{ height: 22 }}
          />
          <Chip
            size="small"
            variant="outlined"
            label={`${item.checksTotal} check${item.checksTotal === 1 ? '' : 's'}`}
            sx={{ height: 22 }}
          />
        </Stack>

        <LinearProgress
          variant="determinate"
          value={Math.max(0, Math.min(100, item.availabilityPercent))}
          color={tone === 'success' ? 'success' : tone === 'pending' ? 'warning' : tone === 'failed' ? 'error' : 'inherit'}
          sx={{ height: 5, borderRadius: 3 }}
        />

        <Tooltip title={item.detail || 'No detail recorded'}>
          <Typography
            variant="caption"
            sx={{
              color: 'text.disabled',
              display: 'block',
              overflow: 'hidden',
              textOverflow: 'ellipsis',
              whiteSpace: 'nowrap',
            }}
          >
            {item.detail || '—'}
          </Typography>
        </Tooltip>

        <Tooltip title={formatExact(item.lastCheckedAt)}>
          <Typography variant="caption" sx={{ color: 'text.disabled' }}>
            Last check {formatWhen(item.lastCheckedAt)}
            {item.consecutiveFailures > 0 &&
              ` · ${item.consecutiveFailures} consecutive failure${item.consecutiveFailures === 1 ? '' : 's'}`}
          </Typography>
        </Tooltip>
      </Stack>
    </Box>
  );
}

export default function IntegrationMonitor({
  dashboard,
  health,
  syncJobs,
  syncStatistics,
  quota,
  loading,
  probing,
  onProbe,
  onRunDueSyncs,
}: IntegrationMonitorProps) {
  const healthy = health.filter((h) => h.status === 'Healthy').length;
  const warning = health.filter((h) => h.status === 'Warning').length;
  const critical = health.filter((h) => h.status === 'Critical').length;

  const failureRate =
    dashboard && dashboard.webhookDeliveries24h > 0
      ? (dashboard.webhookFailures24h / dashboard.webhookDeliveries24h) * 100
      : 0;

  return (
    <Stack spacing={2.5}>
      {/* --------------------------------------------------- operational KPIs */}
      <Grid container spacing={2}>
        {[
          {
            label: 'Active MCP servers',
            value: dashboard?.activeMCPServers ?? 0,
            sub: `${dashboard?.totalMCPServers ?? 0} registered`,
            icon: HubIcon,
            tone: 'primary' as const,
          },
          {
            label: 'Installed connectors',
            value: dashboard?.installedConnectors ?? 0,
            sub: `${dashboard?.availableConnectors ?? 0} in the catalogue`,
            icon: MonitorHeartIcon,
            tone: 'info' as const,
          },
          {
            label: 'Running sync jobs',
            value: dashboard?.runningSyncJobs ?? 0,
            sub: `${(dashboard?.syncSuccessRate ?? 100).toFixed(0)}% success rate`,
            icon: SyncIcon,
            tone: 'success' as const,
          },
          {
            label: 'Failed sync jobs',
            value: dashboard?.failedSyncJobs ?? 0,
            sub: dashboard?.lastSyncAt
              ? `last sync ${formatWhen(dashboard.lastSyncAt)}`
              : 'never synchronised',
            icon: ErrorIcon,
            tone: 'error' as const,
          },
          {
            label: 'Webhook failures (24h)',
            value: dashboard?.webhookFailures24h ?? 0,
            sub: `${failureRate.toFixed(1)}% of ${dashboard?.webhookDeliveries24h ?? 0} deliveries`,
            icon: WebhookIcon,
            tone: 'warning' as const,
          },
          {
            label: 'Average latency',
            value: dashboard?.averageLatencyMs ? `${dashboard.averageLatencyMs} ms` : '—',
            sub: `${dashboard?.expiringTokens ?? 0} OAuth token(s) expiring`,
            icon: SpeedIcon,
            tone: 'secondary' as const,
          },
        ].map((card) => (
          <Grid key={card.label} size={{ xs: 6, sm: 4, lg: 2 }}>
            <KpiCard {...card} loading={loading} />
          </Grid>
        ))}
      </Grid>

      {/* ---------------------------------------------------------- health */}
      <PanelCard
        title="Integration Health"
        subtitle="Availability measured across every probe, not restated from the last one"
        action={
          <Stack direction="row" spacing={1} alignItems="center">
            <Chip
              size="small"
              color="success"
              variant="outlined"
              icon={<CheckCircleIcon />}
              label={`${healthy} healthy`}
            />
            <Chip
              size="small"
              color="warning"
              variant="outlined"
              icon={<WarningIcon />}
              label={`${warning} warning`}
            />
            <Chip
              size="small"
              color="error"
              variant="outlined"
              icon={<ErrorIcon />}
              label={`${critical} critical`}
            />
            <Button
              size="small"
              variant="outlined"
              startIcon={probing ? undefined : <MonitorHeartIcon />}
              disabled={probing || loading}
              onClick={() => void onProbe()}
            >
              {probing ? 'Probing…' : 'Probe now'}
            </Button>
          </Stack>
        }
        flush
      >
        <Box sx={{ p: 1 }}>
          {probing && <LinearProgress sx={{ mb: 1.5, borderRadius: 3 }} />}
          {loading ? (
            <Grid container spacing={1.5}>
              {Array.from({ length: 3 }).map((_, index) => (
                <Grid key={index} size={{ xs: 12, md: 6, lg: 4 }}>
                  <Skeleton variant="rounded" height={160} />
                </Grid>
              ))}
            </Grid>
          ) : health.length === 0 ? (
            <EmptyState
              icon={MonitorHeartIcon}
              title="Nothing has been probed yet"
              description="Health is measured, never assumed. Run a probe to check every registered MCP server, connector, webhook and OAuth token."
              action={{ label: 'Probe now', onClick: () => void onProbe() }}
              dense
            />
          ) : (
            <Grid container spacing={1.5}>
              {health.map((item) => (
                <Grid key={item.integrationId} size={{ xs: 12, md: 6, lg: 4 }}>
                  <HealthCard item={item} />
                </Grid>
              ))}
            </Grid>
          )}
        </Box>
      </PanelCard>

      {/* ------------------------------------------------------- sync jobs */}
      <PanelCard
        title="Synchronization Jobs"
        subtitle={
          syncStatistics
            ? `${syncStatistics.completed} completed · ${syncStatistics.failed} failed · ${syncStatistics.successRate.toFixed(1)}% success · last ${formatWhen(syncStatistics.lastSyncAt)}`
            : 'No synchronisation has run yet'
        }
        action={
          <Button
            size="small"
            variant="outlined"
            startIcon={<SyncIcon />}
            disabled={loading || probing}
            onClick={() => void onRunDueSyncs()}
          >
            Run scheduled syncs
          </Button>
        }
        flush
      >
        <Box sx={{ p: 1 }}>
          {loading ? (
            <Skeleton variant="rounded" height={180} />
          ) : syncJobs.length === 0 ? (
            <EmptyState
              icon={SyncIcon}
              title="No synchronisation jobs"
              description="Install a connector and synchronise it — every run is recorded here with the endpoints it read and how many records came back."
              dense
            />
          ) : (
            <AdminTable
              minWidth={900}
              head={
                <>
                  <HeadCell>Job</HeadCell>
                  <HeadCell>Connector</HeadCell>
                  <HeadCell>Status</HeadCell>
                  <HeadCell align="right">Records</HeadCell>
                  <HeadCell>Read</HeadCell>
                  <HeadCell>Started</HeadCell>
                  <HeadCell align="right">Duration</HeadCell>
                  <HeadCell>Triggered by</HeadCell>
                </>
              }
            >
              {syncJobs.map((job) => (
                <Row key={job.jobId}>
                  <Cell>
                    <Typography variant="caption" sx={{ fontFamily: MONO_STACK }}>
                      {job.jobId}
                    </Typography>
                  </Cell>
                  <Cell bold>{job.connectorName}</Cell>
                  <Cell>
                    <StatusPill status={job.status} title={job.errorMessage ?? undefined} />
                  </Cell>
                  <Cell align="right">{job.recordsProcessed.toLocaleString()}</Cell>
                  <Cell>
                    {job.errorMessage ? (
                      <Tooltip title={job.errorMessage}>
                        <Typography
                          variant="caption"
                          sx={{
                            color: 'error.main',
                            display: 'block',
                            maxWidth: 220,
                            overflow: 'hidden',
                            textOverflow: 'ellipsis',
                            whiteSpace: 'nowrap',
                          }}
                        >
                          {job.errorMessage}
                        </Typography>
                      </Tooltip>
                    ) : job.detail.length === 0 ? (
                      <Typography variant="caption" sx={{ color: 'text.disabled' }}>
                        —
                      </Typography>
                    ) : (
                      <Stack direction="row" spacing={0.5} flexWrap="wrap" useFlexGap>
                        {job.detail.map((entry) => (
                          <Tooltip
                            key={entry.resource}
                            title={`${entry.records} record(s) in ${formatDuration(entry.latencyMs)}`}
                          >
                            <Chip
                              size="small"
                              variant="outlined"
                              label={`${entry.resource}: ${entry.records}`}
                              sx={{ height: 20, fontSize: '0.6875rem' }}
                            />
                          </Tooltip>
                        ))}
                      </Stack>
                    )}
                  </Cell>
                  <Cell nowrap>
                    <Tooltip title={formatExact(job.startedAt)}>
                      <span>{formatWhen(job.startedAt)}</span>
                    </Tooltip>
                  </Cell>
                  <Cell align="right" nowrap>
                    {formatDuration(job.durationMs)}
                  </Cell>
                  <Cell>{job.triggeredBy}</Cell>
                </Row>
              ))}
            </AdminTable>
          )}
        </Box>
      </PanelCard>

      {/* ----------------------------------------------------------- quota */}
      <PanelCard
        title="API Consumption (24h)"
        subtitle="The platform's own calls per connector. A vendor's rate-limit counter is not visible from here, so none is claimed."
        flush
      >
        <Box sx={{ p: 1 }}>
          {loading ? (
            <Skeleton variant="rounded" height={120} />
          ) : quota.length === 0 ? (
            <EmptyState
              icon={SpeedIcon}
              title="No connector traffic in the last 24 hours"
              description="Synchronise a connector and its consumption appears here."
              dense
            />
          ) : (
            <AdminTable
              minWidth={560}
              head={
                <>
                  <HeadCell>Connector</HeadCell>
                  <HeadCell align="right">Calls</HeadCell>
                  <HeadCell align="right">Records</HeadCell>
                  <HeadCell align="right">Avg duration</HeadCell>
                  <HeadCell>Share of traffic</HeadCell>
                </>
              }
            >
              {quota.map((entry) => {
                const total = quota.reduce((sum, item) => sum + item.calls24h, 0) || 1;
                const share = (entry.calls24h / total) * 100;
                return (
                  <Row key={entry.connectorId}>
                    <Cell bold>{entry.connectorName}</Cell>
                    <Cell align="right">{entry.calls24h.toLocaleString()}</Cell>
                    <Cell align="right">{entry.records24h.toLocaleString()}</Cell>
                    <Cell align="right" nowrap>
                      {formatDuration(entry.averageDurationMs)}
                    </Cell>
                    <Cell>
                      <Stack direction="row" spacing={1} alignItems="center">
                        <LinearProgress
                          variant="determinate"
                          value={share}
                          sx={{ flex: 1, height: 5, borderRadius: 3, minWidth: 80 }}
                        />
                        <Typography variant="caption" sx={{ color: 'text.disabled', minWidth: 34 }}>
                          {share.toFixed(0)}%
                        </Typography>
                      </Stack>
                    </Cell>
                  </Row>
                );
              })}
            </AdminTable>
          )}
        </Box>
      </PanelCard>

      <Divider />
    </Stack>
  );
}
