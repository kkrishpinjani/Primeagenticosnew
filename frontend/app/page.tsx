'use client';

import * as React from 'react';
import {
  Box,
  Button,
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
import DownloadIcon from '@mui/icons-material/CloudDownload';
import MemoryIcon from '@mui/icons-material/Memory';
import RefreshIcon from '@mui/icons-material/Refresh';
import SchemaIcon from '@mui/icons-material/Schema';
import SmartToyIcon from '@mui/icons-material/SmartToy';
import type { SvgIconComponent } from '@mui/icons-material';
import { motion } from 'framer-motion';

import AppShell from '@/components/layout/AppShell';
import ApprovalBreakdown from '@/components/charts/ApprovalBreakdown';
import AreaTrend from '@/components/charts/AreaTrend';
import ActivityTimeline from '@/components/dashboard/ActivityTimeline';
import WorkflowActivityTable from '@/components/dashboard/WorkflowActivityTable';
import PanelCard from '@/components/common/PanelCard';
import StatCard from '@/components/common/StatCard';
import { ErrorState } from '@/components/common/StateViews';
import { useAuth } from '@/hooks/useAuth';
import { dashboardApi } from '@/services/dashboardApi';
import type { DashboardOverview } from '@/types/dashboard';

const KPI_ICONS: Record<string, SvgIconComponent> = {
  workflows: AccountTreeIcon,
  agents: SmartToyIcon,
  approvals: AssignmentTurnedInIcon,
  memory: MemoryIcon,
  graph: SchemaIcon,
  downloads: DownloadIcon,
};

function greeting(): string {
  const h = new Date().getHours();
  if (h < 12) return 'Good morning';
  if (h < 18) return 'Good afternoon';
  return 'Good evening';
}

function DashboardContent() {
  const { user } = useAuth();
  const [data, setData] = React.useState<DashboardOverview | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const [loading, setLoading] = React.useState(true);

  const load = React.useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      setData(await dashboardApi.overview());
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load the dashboard');
    } finally {
      setLoading(false);
    }
  }, []);

  React.useEffect(() => {
    void load();
  }, [load]);

  if (error) {
    return (
      <Card>
        <CardContent>
          <ErrorState description={error} onRetry={load} />
        </CardContent>
      </Card>
    );
  }

  const firstName = user?.fullName.split(' ')[0] ?? '';

  return (
    <Stack spacing={3}>
      {/* Page header */}
      <Stack
        component={motion.div}
        initial={{ opacity: 0, y: -10 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.4 }}
        direction={{ xs: 'column', sm: 'row' }}
        justifyContent="space-between"
        alignItems={{ xs: 'flex-start', sm: 'center' }}
        spacing={2}
      >
        <Box>
          <Typography variant="h4">
            {greeting()}
            {firstName && `, ${firstName}`}
          </Typography>
          <Typography variant="body2" sx={{ color: 'text.secondary', mt: 0.5 }}>
            Here is what your agentic estate has been doing across the last 14 days.
          </Typography>
        </Box>

        <Stack direction="row" spacing={1.5} alignItems="center">
          {data && (
            <Chip
              size="small"
              color="success"
              variant="outlined"
              label={`Uptime ${data.health.uptime ?? '—'}`}
            />
          )}
          <Button
            variant="outlined"
            size="small"
            startIcon={<RefreshIcon />}
            onClick={load}
            disabled={loading}
          >
            Refresh
          </Button>
        </Stack>
      </Stack>

      {/* KPI row */}
      <Grid container spacing={2.5}>
        {loading || !data
          ? Array.from({ length: 6 }).map((_, i) => (
              <Grid key={i} size={{ xs: 12, sm: 6, md: 4, xl: 2 }}>
                <StatCard loading title="" value={0} icon={SmartToyIcon} />
              </Grid>
            ))
          : data.kpis.map((kpi, i) => (
              <Grid key={kpi.id} size={{ xs: 12, sm: 6, md: 4, xl: 2 }}>
                <StatCard
                  index={i}
                  title={kpi.title}
                  value={kpi.value}
                  unit={kpi.unit}
                  change={kpi.change}
                  trend={kpi.trend}
                  tone={kpi.color}
                  icon={KPI_ICONS[kpi.id] ?? SmartToyIcon}
                />
              </Grid>
            ))}
      </Grid>

      {/* Charts */}
      <Grid container spacing={2.5}>
        <Grid size={{ xs: 12, lg: 8 }}>
          <PanelCard
            title="Workflow activity"
            subtitle="Executions per day, last 14 days"
            delay={0.1}
          >
            {loading ? (
              <Skeleton variant="rounded" height={240} />
            ) : (
              <AreaTrend data={data!.charts.workflowActivity} slot={0} seriesLabel="executions" />
            )}
          </PanelCard>
        </Grid>

        <Grid size={{ xs: 12, lg: 4 }}>
          <PanelCard title="Approvals" subtitle="Lifetime by outcome" delay={0.16}>
            {loading ? (
              <Skeleton variant="rounded" height={240} />
            ) : (
              <ApprovalBreakdown data={data!.charts.approvals} />
            )}
          </PanelCard>
        </Grid>

        <Grid size={{ xs: 12, lg: 8 }}>
          <PanelCard
            title="Recent workflow runs"
            subtitle="Most recent executions across all crews"
            delay={0.22}
          >
            {loading ? (
              <Stack spacing={1.5}>
                {Array.from({ length: 5 }).map((_, i) => (
                  <Skeleton key={i} variant="rounded" height={44} />
                ))}
              </Stack>
            ) : (
              <WorkflowActivityTable rows={data!.recentWorkflows} />
            )}
          </PanelCard>
        </Grid>

        <Grid size={{ xs: 12, lg: 4 }}>
          <PanelCard title="Execution timeline" subtitle="Live platform events" delay={0.28}>
            {loading ? (
              <Stack spacing={1.5}>
                {Array.from({ length: 5 }).map((_, i) => (
                  <Skeleton key={i} variant="rounded" height={40} />
                ))}
              </Stack>
            ) : (
              <ActivityTimeline events={data!.timeline} />
            )}
          </PanelCard>
        </Grid>

        <Grid size={12}>
          <PanelCard
            title="Memory growth"
            subtitle="Memories written per day, last 14 days"
            delay={0.34}
          >
            {loading ? (
              <Skeleton variant="rounded" height={200} />
            ) : (
              <AreaTrend
                data={data!.charts.memoryGrowth}
                slot={1}
                seriesLabel="memories"
                height={200}
              />
            )}
          </PanelCard>
        </Grid>
      </Grid>
    </Stack>
  );
}

export default function DashboardPage() {
  return (
    <AppShell>
      <DashboardContent />
    </AppShell>
  );
}
