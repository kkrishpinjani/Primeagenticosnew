'use client';

/**
 * Embedded n8n Workflow Automation Studio — executive dashboard (Sprint 21).
 *
 * Platform-oriented rather than a reproduction of n8n's own admin screen:
 * workflow inventory, execution volume/success/runtime and connection
 * health, all sourced from the real connected n8n instance through the
 * platform's own proxy, not from n8n's UI.
 */

import * as React from 'react';
import { Box, Card, CardContent, Chip, Grid, LinearProgress, Skeleton, Stack, Typography } from '@mui/material';
import AccountTreeIcon from '@mui/icons-material/AccountTree';
import CheckCircleIcon from '@mui/icons-material/CheckCircle';
import ErrorOutlineIcon from '@mui/icons-material/ErrorOutline';
import HubIcon from '@mui/icons-material/Hub';
import PlayCircleIcon from '@mui/icons-material/PlayCircle';
import SpeedIcon from '@mui/icons-material/Speed';
import TimerIcon from '@mui/icons-material/Timer';
import WebhookIcon from '@mui/icons-material/Webhook';
import type { SvgIconComponent } from '@mui/icons-material';
import { motion } from 'framer-motion';

import { EmptyState } from '@/components/common/StateViews';
import type { N8nDashboard as N8nDashboardStats, N8nExecution, N8nWorkflow } from '@/types/n8n';

interface N8nDashboardProps {
  dashboard: N8nDashboardStats | null;
  workflows: N8nWorkflow[];
  executions: N8nExecution[];
  loading?: boolean;
}

function formatNumber(value: number): string {
  return new Intl.NumberFormat('en-US', { notation: value >= 1000 ? 'compact' : 'standard', maximumFractionDigits: 1 }).format(value);
}

function formatDuration(ms: number): string {
  if (!ms) return '—';
  return ms < 1000 ? `${Math.round(ms)} ms` : `${(ms / 1000).toFixed(2)} s`;
}

const STATUS_COLOR: Record<N8nWorkflow['status'], 'default' | 'success' | 'warning' | 'error' | 'primary'> = {
  active: 'success',
  inactive: 'default',
  running: 'primary',
  success: 'success',
  failed: 'error',
  waiting: 'warning',
  cancelled: 'default',
  unknown: 'default',
};

const EXECUTION_STATUS: Record<N8nExecution['status'], { label: string; color: 'default' | 'success' | 'warning' | 'error' | 'primary'; icon: SvgIconComponent }> = {
  active: { label: 'Active', color: 'success', icon: CheckCircleIcon },
  inactive: { label: 'Inactive', color: 'default', icon: ErrorOutlineIcon },
  running: { label: 'Running', color: 'primary', icon: SpeedIcon },
  success: { label: 'Success', color: 'success', icon: CheckCircleIcon },
  failed: { label: 'Failed', color: 'error', icon: ErrorOutlineIcon },
  waiting: { label: 'Waiting', color: 'warning', icon: TimerIcon },
  cancelled: { label: 'Cancelled', color: 'default', icon: ErrorOutlineIcon },
  unknown: { label: 'Unknown', color: 'default', icon: ErrorOutlineIcon },
};

function MetricCard({
  title,
  value,
  subtitle,
  icon: Icon,
  tone = 'primary',
  delay = 0,
}: {
  title: string;
  value: string | number;
  subtitle?: string;
  icon: SvgIconComponent;
  tone?: 'primary' | 'success' | 'warning' | 'error';
  delay?: number;
}) {
  return (
    <Card component={motion.div} initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.32, delay }} sx={{ height: '100%' }}>
      <CardContent>
        <Stack direction="row" justifyContent="space-between" alignItems="flex-start">
          <Box>
            <Typography variant="body2" sx={{ color: 'text.secondary' }}>
              {title}
            </Typography>
            <Typography variant="h4" sx={{ fontWeight: 750, mt: 0.5, letterSpacing: '-0.02em' }}>
              {value}
            </Typography>
            {subtitle && (
              <Typography variant="caption" sx={{ color: 'text.disabled' }}>
                {subtitle}
              </Typography>
            )}
          </Box>
          <Box
            sx={(t) => ({
              width: 40,
              height: 40,
              borderRadius: 2,
              display: 'grid',
              placeItems: 'center',
              color: t.vars.palette[tone].main,
              bgcolor: `rgba(${t.vars.palette[tone].mainChannel} / 0.12)`,
            })}
          >
            <Icon sx={{ fontSize: 20 }} />
          </Box>
        </Stack>
      </CardContent>
    </Card>
  );
}

function HealthItem({ label, status, tone }: { label: string; status: string; tone: 'success' | 'warning' | 'error' }) {
  const Icon = tone === 'success' ? CheckCircleIcon : ErrorOutlineIcon;
  return (
    <Card variant="outlined" sx={{ p: 1.5 }}>
      <Stack direction="row" justifyContent="space-between" alignItems="center">
        <Stack direction="row" spacing={1} alignItems="center">
          <Icon color={tone} sx={{ fontSize: 16 }} />
          <Typography variant="body2" sx={{ fontWeight: 600 }}>
            {label}
          </Typography>
        </Stack>
        <Chip size="small" label={status} color={tone} variant="outlined" />
      </Stack>
    </Card>
  );
}

export default function N8nDashboard({ dashboard, workflows, executions, loading = false }: N8nDashboardProps) {
  const successRate = dashboard?.successRate ?? 0;
  const recentWorkflows = workflows.slice(0, 6);
  const recentExecutions = executions.slice(0, 8);

  if (loading && !dashboard) {
    return (
      <Grid container spacing={2}>
        {Array.from({ length: 4 }).map((_, i) => (
          <Grid key={i} size={{ xs: 12, sm: 6, lg: 3 }}>
            <Skeleton variant="rounded" height={110} />
          </Grid>
        ))}
      </Grid>
    );
  }

  return (
    <Stack spacing={3}>
      <Grid container spacing={2}>
        <Grid size={{ xs: 12, sm: 6, lg: 3 }}>
          <MetricCard title="Active Workflows" value={dashboard?.activeWorkflows ?? 0} subtitle={`${dashboard?.inactiveWorkflows ?? 0} inactive`} icon={AccountTreeIcon} />
        </Grid>
        <Grid size={{ xs: 12, sm: 6, lg: 3 }}>
          <MetricCard title="Executions Today" value={formatNumber(dashboard?.executionsToday ?? 0)} subtitle={`${dashboard?.successfulExecutionsToday ?? 0} successful`} icon={PlayCircleIcon} delay={0.04} />
        </Grid>
        <Grid size={{ xs: 12, sm: 6, lg: 3 }}>
          <MetricCard title="Success Rate" value={`${successRate.toFixed(1)}%`} subtitle="Today's completed runs" icon={CheckCircleIcon} tone="success" delay={0.08} />
        </Grid>
        <Grid size={{ xs: 12, sm: 6, lg: 3 }}>
          <MetricCard title="Average Runtime" value={formatDuration(dashboard?.averageExecutionTimeMs ?? 0)} subtitle="End-to-end duration" icon={TimerIcon} delay={0.12} />
        </Grid>
      </Grid>

      <Grid container spacing={2}>
        <Grid size={{ xs: 12, sm: 6, lg: 3 }}>
          <MetricCard title="Failed Today" value={dashboard?.failedExecutionsToday ?? 0} subtitle="Needs attention" icon={ErrorOutlineIcon} tone="error" delay={0.16} />
        </Grid>
        <Grid size={{ xs: 12, sm: 6, lg: 3 }}>
          <MetricCard title="Running Now" value={dashboard?.runningExecutions ?? 0} subtitle="In progress" icon={SpeedIcon} tone="warning" delay={0.2} />
        </Grid>
        <Grid size={{ xs: 12, sm: 6, lg: 3 }}>
          <MetricCard title="Executions This Month" value={formatNumber(dashboard?.executionsThisMonth ?? 0)} subtitle={`${dashboard?.failedExecutionsThisMonth ?? 0} failed`} icon={PlayCircleIcon} delay={0.24} />
        </Grid>
        <Grid size={{ xs: 12, sm: 6, lg: 3 }}>
          <MetricCard title="Credentials" value={dashboard?.totalCredentials ?? 0} subtitle="Referenced by workflows" icon={WebhookIcon} delay={0.28} />
        </Grid>
      </Grid>

      <Card>
        <CardContent>
          <Stack spacing={2}>
            <Stack direction="row" spacing={1} alignItems="center">
              <HubIcon color="primary" fontSize="small" />
              <Typography variant="h6" sx={{ fontWeight: 700 }}>
                Execution Health
              </Typography>
              <Chip label={dashboard?.connected ? 'Connected' : 'Disconnected'} color={dashboard?.connected ? 'success' : 'default'} size="small" />
            </Stack>
            <Box>
              <Stack direction="row" justifyContent="space-between" sx={{ mb: 0.5 }}>
                <Typography variant="caption" sx={{ color: 'text.secondary' }}>
                  Success
                </Typography>
                <Typography variant="caption" sx={{ fontWeight: 700 }}>
                  {successRate.toFixed(1)}%
                </Typography>
              </Stack>
              <LinearProgress variant="determinate" value={successRate} color="success" sx={{ height: 8, borderRadius: 4 }} />
            </Box>
            <Grid container spacing={2}>
              <Grid size={{ xs: 12, md: 4 }}>
                <HealthItem label="n8n Instance" status={dashboard?.connected ? 'Connected' : 'Disconnected'} tone={dashboard?.connected ? 'success' : 'error'} />
              </Grid>
              <Grid size={{ xs: 12, md: 4 }}>
                <HealthItem label="Execution Engine" status={dashboard?.connected ? 'Healthy' : 'Unavailable'} tone={dashboard?.connected ? 'success' : 'warning'} />
              </Grid>
              <Grid size={{ xs: 12, md: 4 }}>
                <HealthItem label="Governance" status="Enforced" tone="success" />
              </Grid>
            </Grid>
          </Stack>
        </CardContent>
      </Card>

      <Card>
        <CardContent>
          <Stack spacing={2}>
            <Stack direction="row" justifyContent="space-between" alignItems="center">
              <Stack direction="row" spacing={1} alignItems="center">
                <AccountTreeIcon color="primary" fontSize="small" />
                <Typography variant="h6" sx={{ fontWeight: 700 }}>
                  Recent Workflows
                </Typography>
              </Stack>
              <Chip label={`${workflows.length} in catalogue`} size="small" variant="outlined" />
            </Stack>

            {recentWorkflows.length === 0 ? (
              <EmptyState icon={AccountTreeIcon} title="No n8n workflows yet" description="Connect n8n and create a workflow to see it here." dense />
            ) : (
              <Stack spacing={1}>
                {recentWorkflows.map((workflow) => (
                  <Card key={workflow.id} variant="outlined" sx={{ p: 1.5 }}>
                    <Stack direction={{ xs: 'column', md: 'row' }} spacing={2} justifyContent="space-between">
                      <Box sx={{ minWidth: 0 }}>
                        <Typography sx={{ fontWeight: 600 }} noWrap>
                          {workflow.name}
                        </Typography>
                        <Typography variant="body2" sx={{ color: 'text.secondary' }} noWrap>
                          {workflow.trigger ? `Trigger: ${workflow.trigger.type}` : 'No trigger configured'}
                        </Typography>
                      </Box>
                      <Stack direction="row" spacing={1} alignItems="center" flexWrap="wrap" useFlexGap>
                        <Chip size="small" label={workflow.active ? 'Active' : 'Inactive'} color={STATUS_COLOR[workflow.status]} variant="outlined" />
                      </Stack>
                    </Stack>
                  </Card>
                ))}
              </Stack>
            )}
          </Stack>
        </CardContent>
      </Card>

      <Card>
        <CardContent>
          <Stack spacing={2}>
            <Stack direction="row" spacing={1} alignItems="center">
              <PlayCircleIcon color="primary" fontSize="small" />
              <Typography variant="h6" sx={{ fontWeight: 700 }}>
                Recent Executions
              </Typography>
            </Stack>

            {recentExecutions.length === 0 ? (
              <EmptyState icon={PlayCircleIcon} title="No executions recorded" description="Run a workflow from the Workflows tab to see activity here." dense />
            ) : (
              <Stack spacing={1}>
                {recentExecutions.map((execution) => {
                  const config = EXECUTION_STATUS[execution.status];
                  return (
                    <Card key={execution.id} variant="outlined" sx={{ p: 1.5 }}>
                      <Stack direction={{ xs: 'column', md: 'row' }} justifyContent="space-between" spacing={1}>
                        <Box sx={{ minWidth: 0 }}>
                          <Typography variant="body2" sx={{ fontWeight: 600 }} noWrap>
                            {execution.workflowName || execution.workflowId}
                          </Typography>
                          <Typography variant="caption" sx={{ color: 'text.secondary' }}>
                            {execution.id}
                          </Typography>
                        </Box>
                        <Stack direction="row" spacing={1} alignItems="center">
                          <Chip size="small" icon={<config.icon sx={{ fontSize: 14 }} />} label={config.label} color={config.color} variant="outlined" />
                          <Typography variant="caption" sx={{ color: 'text.secondary' }}>
                            {formatDuration(execution.durationMs ?? 0)}
                          </Typography>
                        </Stack>
                      </Stack>
                    </Card>
                  );
                })}
              </Stack>
            )}
          </Stack>
        </CardContent>
      </Card>
    </Stack>
  );
}
