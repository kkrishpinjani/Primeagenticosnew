'use client';

import * as React from 'react';
import {
  Box,
  Card,
  CardContent,
  Chip,
  Grid,
  Skeleton,
  Stack,
  Typography,
} from '@mui/material';
import AccountTreeIcon from '@mui/icons-material/AccountTree';
import AssignmentTurnedInIcon from '@mui/icons-material/AssignmentTurnedIn';
import ErrorOutlineIcon from '@mui/icons-material/ErrorOutline';
import LayersIcon from '@mui/icons-material/Layers';
import SmartToyIcon from '@mui/icons-material/SmartToy';
import { motion } from 'framer-motion';

import PageHeader from '@/components/common/PageHeader';
import PanelCard from '@/components/common/PanelCard';
import StatCard from '@/components/common/StatCard';
import { ErrorState } from '@/components/common/StateViews';
import AppShell from '@/components/layout/AppShell';
import LogViewer from '@/components/monitoring/LogViewer';
import ResourceChart from '@/components/monitoring/ResourceChart';
import { useEventStream } from '@/hooks/useEventStream';
import { monitoringApi } from '@/services/orchestrationApi';
import type { PlatformEvent, SystemMetrics } from '@/types/workflow';

const STATUS_COPY = {
  live: { label: 'Live', color: 'success' as const },
  connecting: { label: 'Connecting…', color: 'warning' as const },
  offline: { label: 'Reconnecting…', color: 'error' as const },
};

function MonitoringContent() {
  const stream = useEventStream(true);

  const [seedMetrics, setSeedMetrics] = React.useState<SystemMetrics | null>(null);
  const [seedEvents, setSeedEvents] = React.useState<PlatformEvent[]>([]);
  const [seedHistory, setSeedHistory] = React.useState<
    { at: string; cpu: number; memory: number }[]
  >([]);
  const [loading, setLoading] = React.useState(true);
  const [error, setError] = React.useState<string | null>(null);

  const load = React.useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const snap = await monitoringApi.snapshot();
      setSeedMetrics(snap.metrics);
      setSeedEvents(snap.events);
      setSeedHistory(snap.history);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load monitoring data');
    } finally {
      setLoading(false);
    }
  }, []);

  React.useEffect(() => {
    void load();
  }, [load]);

  // The socket supplies deltas; the REST snapshot supplies the backlog. Merge
  // so the page is populated before the first tick lands.
  const metrics = stream.metrics ?? seedMetrics;
  const history = stream.history.length > 4 ? stream.history : seedHistory;
  const events = React.useMemo(() => {
    const seen = new Set(stream.events.map((e) => e.seq));
    return [...seedEvents.filter((e) => !seen.has(e.seq)), ...stream.events];
  }, [seedEvents, stream.events]);

  const status = STATUS_COPY[stream.status];

  if (error) {
    return (
      <Card>
        <CardContent>
          <ErrorState description={error} onRetry={load} />
        </CardContent>
      </Card>
    );
  }

  return (
    <Stack spacing={3}>
      <PageHeader
        title="Monitoring"
        subtitle="Live runtime telemetry streamed over WebSocket"
        actions={
          <Chip
            color={status.color}
            variant="outlined"
            label={
              <Stack direction="row" spacing={0.75} alignItems="center">
                <Box
                  component={motion.span}
                  animate={
                    stream.status === 'live' ? { opacity: [1, 0.3, 1] } : { opacity: 1 }
                  }
                  transition={{ duration: 1.8, repeat: Infinity }}
                  sx={{
                    width: 7,
                    height: 7,
                    borderRadius: '50%',
                    bgcolor: `${status.color}.main`,
                  }}
                />
                <span>{status.label}</span>
              </Stack>
            }
          />
        }
      />

      <Grid container spacing={2.5}>
        {[
          {
            title: 'Running Agents',
            value: metrics?.runningAgents ?? 0,
            icon: SmartToyIcon,
            tone: 'primary' as const,
          },
          {
            title: 'Running Workflows',
            value: metrics?.runningWorkflows ?? 0,
            icon: AccountTreeIcon,
            tone: 'secondary' as const,
          },
          {
            title: 'Awaiting Approval',
            value: metrics?.pendingApprovals ?? 0,
            icon: AssignmentTurnedInIcon,
            tone: 'warning' as const,
          },
          {
            title: 'Queue Depth',
            value: metrics?.queueDepth ?? 0,
            icon: LayersIcon,
            tone: 'info' as const,
          },
          {
            title: 'Failures (1h)',
            value: metrics?.failuresLastHour ?? 0,
            icon: ErrorOutlineIcon,
            tone: 'error' as const,
          },
        ].map((kpi, i) => (
          <Grid key={kpi.title} size={{ xs: 12, sm: 6, md: 4, xl: 2.4 }}>
            {loading && !metrics ? (
              <StatCard loading title="" value={0} icon={SmartToyIcon} />
            ) : (
              <StatCard
                index={i}
                title={kpi.title}
                value={kpi.value}
                icon={kpi.icon}
                tone={kpi.tone}
              />
            )}
          </Grid>
        ))}
      </Grid>

      <Grid container spacing={2.5}>
        <Grid size={{ xs: 12, lg: 5 }}>
          <PanelCard
            title="Host resources"
            subtitle="Sampled every 2 seconds"
            delay={0.1}
          >
            {loading && history.length === 0 ? (
              <Skeleton variant="rounded" height={240} />
            ) : (
              <Box sx={{ height: 260 }}>
                <ResourceChart data={history} />
              </Box>
            )}
          </PanelCard>
        </Grid>

        <Grid size={{ xs: 12, lg: 7 }}>
          <PanelCard
            title="Event stream"
            subtitle={`${events.length} events buffered`}
            delay={0.16}
          >
            {loading && events.length === 0 ? (
              <Skeleton variant="rounded" height={340} />
            ) : (
              <Box sx={{ height: 380 }}>
                <LogViewer events={events} />
              </Box>
            )}
          </PanelCard>
        </Grid>
      </Grid>

      <Card>
        <CardContent>
          <Typography variant="caption" sx={{ color: 'text.disabled' }}>
            Host CPU and memory are synthesised on a random walk — a demo container has no
            meaningful load, and a flat line reads as broken rather than healthy. Every other
            figure on this page (agents, workflows, approvals, queue depth, failures) is a live
            count from the database, and the event stream is real platform traffic.
          </Typography>
        </CardContent>
      </Card>
    </Stack>
  );
}

export default function MonitoringPage() {
  return (
    <AppShell>
      <MonitoringContent />
    </AppShell>
  );
}
