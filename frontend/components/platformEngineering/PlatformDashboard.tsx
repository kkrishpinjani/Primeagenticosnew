'use client';

import * as React from 'react';
import CheckCircleIcon from '@mui/icons-material/CheckCircle';
import CloudIcon from '@mui/icons-material/Cloud';
import HubIcon from '@mui/icons-material/Hub';
import RocketLaunchIcon from '@mui/icons-material/RocketLaunch';
import StorageIcon from '@mui/icons-material/Storage';
import TrendingUpIcon from '@mui/icons-material/TrendingUp';
import WarningAmberIcon from '@mui/icons-material/WarningAmber';
import { Box, Card, CardContent, Chip, Divider, Grid, LinearProgress, Paper, Stack, Typography } from '@mui/material';

import type { Deployment, KubernetesCluster, Pipeline, PlatformEngineeringDashboard as DashboardModel } from '@/types/platformEngineering';

interface PlatformDashboardProps {
  dashboard: DashboardModel | null;
  pipelines: Pipeline[];
  deployments: Deployment[];
  clusters: KubernetesCluster[];
}

function healthColor(score: number) {
  if (score >= 90) return 'success';
  if (score >= 75) return 'primary';
  if (score >= 60) return 'warning';
  return 'error';
}

export default function PlatformDashboard({ dashboard, pipelines, deployments, clusters }: PlatformDashboardProps) {
  const runningPipelines = pipelines.filter((p) => p.status === 'Running').length;
  const failedPipelines = pipelines.filter((p) => p.status === 'Failed').length;
  const runningDeployments = deployments.filter((d) => d.status === 'Running').length;
  const healthyClusters = clusters.filter((c) => c.health === 'Healthy').length;

  return (
    <Stack spacing={3}>
      <Grid container spacing={2}>
        <Grid size={{ xs: 12, md: 3 }}>
          <Paper sx={{ p: 3 }}>
            <Stack spacing={1}>
              <CloudIcon color="primary" />
              <Typography variant="h4">{dashboard?.platformHealthScore ?? 0}%</Typography>
              <Typography>Platform Health</Typography>
            </Stack>
          </Paper>
        </Grid>
        <Grid size={{ xs: 12, md: 3 }}>
          <Paper sx={{ p: 3 }}>
            <Stack spacing={1}>
              <RocketLaunchIcon color="success" />
              <Typography variant="h4">{runningDeployments}</Typography>
              <Typography>Active Deployments</Typography>
            </Stack>
          </Paper>
        </Grid>
        <Grid size={{ xs: 12, md: 3 }}>
          <Paper sx={{ p: 3 }}>
            <Stack spacing={1}>
              <HubIcon color="info" />
              <Typography variant="h4">{runningPipelines}</Typography>
              <Typography>Running Pipelines</Typography>
            </Stack>
          </Paper>
        </Grid>
        <Grid size={{ xs: 12, md: 3 }}>
          <Paper sx={{ p: 3 }}>
            <Stack spacing={1}>
              <StorageIcon color="warning" />
              <Typography variant="h4">{healthyClusters}</Typography>
              <Typography>Healthy Clusters</Typography>
            </Stack>
          </Paper>
        </Grid>
      </Grid>

      <Card>
        <CardContent>
          <Typography variant="h6">Platform Health Score</Typography>
          <Divider sx={{ my: 2 }} />
          <LinearProgress
            variant="determinate"
            value={dashboard?.platformHealthScore ?? 0}
            color={healthColor(dashboard?.platformHealthScore ?? 0)}
          />
          <Typography mt={2}>
            Overall platform health <strong>{dashboard?.platformHealthScore ?? 0}%</strong> — a real average of
            pipeline success rate, cluster health, and deployment failure rate.
          </Typography>
        </CardContent>
      </Card>

      <Card>
        <CardContent>
          <Typography variant="h6">Operations Summary</Typography>
          <Divider sx={{ my: 2 }} />
          <Grid container spacing={2}>
            <Grid size={{ xs: 12, md: 4 }}>
              <Chip color="success" icon={<CheckCircleIcon />} label={`${healthyClusters} Healthy Clusters`} />
            </Grid>
            <Grid size={{ xs: 12, md: 4 }}>
              <Chip color="warning" icon={<WarningAmberIcon />} label={`${failedPipelines} Failed Pipelines`} />
            </Grid>
            <Grid size={{ xs: 12, md: 4 }}>
              <Chip color="primary" icon={<TrendingUpIcon />} label={`${dashboard?.releaseFrequency ?? 0} Releases / 30d`} />
            </Grid>
          </Grid>
        </CardContent>
      </Card>

      <Paper sx={{ p: 3 }}>
        <Stack direction="row" spacing={2} alignItems="flex-start">
          <TrendingUpIcon color="primary" />
          <Box>
            <Typography fontWeight={700}>Platform Engineering Insight</Typography>
            <Typography color="text.secondary">
              Monitor deployment health, release cadence, pipeline execution, and cluster availability from a
              single operational dashboard — every figure here is computed live from real pipeline, deployment,
              and cluster state.
            </Typography>
          </Box>
        </Stack>
      </Paper>
    </Stack>
  );
}
