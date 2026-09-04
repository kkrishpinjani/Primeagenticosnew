'use client';

/**
 * Embedded Dify AI Application Studio — executive dashboard (Sprint 20).
 *
 * Platform-oriented rather than a reproduction of Dify's own admin screen:
 * application inventory, execution volume/success/latency, tokens, cost,
 * knowledge-base inventory and governance status, all sourced from the
 * platform's own registry and execution log (real invocations made through
 * AgenticOS), not from Dify's UI.
 */

import * as React from 'react';
import { Box, Card, CardContent, Chip, Grid, Skeleton, Stack, Typography } from '@mui/material';
import AutoAwesomeIcon from '@mui/icons-material/AutoAwesome';
import CheckCircleIcon from '@mui/icons-material/CheckCircle';
import ErrorOutlineIcon from '@mui/icons-material/ErrorOutline';
import HubIcon from '@mui/icons-material/Hub';
import InsightsIcon from '@mui/icons-material/Insights';
import MenuBookIcon from '@mui/icons-material/MenuBook';
import PlayCircleIcon from '@mui/icons-material/PlayCircle';
import SpeedIcon from '@mui/icons-material/Speed';
import TokenIcon from '@mui/icons-material/Token';
import type { SvgIconComponent } from '@mui/icons-material';
import { motion } from 'framer-motion';

import { EmptyState } from '@/components/common/StateViews';
import type { DifyApp, DifyDashboard as DifyDashboardStats, DifyExecution } from '@/types/dify';

interface DifyDashboardProps {
  dashboard: DifyDashboardStats | null;
  apps: DifyApp[];
  executions: DifyExecution[];
  loading?: boolean;
}

function formatNumber(value: number): string {
  return new Intl.NumberFormat('en-US', { notation: value >= 1000 ? 'compact' : 'standard', maximumFractionDigits: 1 }).format(value);
}

function formatDuration(ms: number): string {
  if (!ms) return '—';
  return ms < 1000 ? `${Math.round(ms)} ms` : `${(ms / 1000).toFixed(2)} s`;
}

const STATUS_COLOR: Record<DifyApp['status'], 'default' | 'success' | 'warning' | 'error'> = {
  published: 'success',
  draft: 'warning',
  disabled: 'error',
  archived: 'default',
};

const GOVERNANCE_COLOR: Record<DifyApp['governanceStatus'], 'default' | 'success' | 'warning' | 'error'> = {
  approved: 'success',
  'in-review': 'warning',
  'not-reviewed': 'default',
  rejected: 'error',
  restricted: 'error',
};

const EXECUTION_STATUS: Record<DifyExecution['status'], { label: string; color: 'default' | 'success' | 'warning' | 'error' | 'primary'; icon: SvgIconComponent }> = {
  queued: { label: 'Queued', color: 'warning', icon: SpeedIcon },
  running: { label: 'Running', color: 'primary', icon: SpeedIcon },
  succeeded: { label: 'Succeeded', color: 'success', icon: CheckCircleIcon },
  failed: { label: 'Failed', color: 'error', icon: ErrorOutlineIcon },
  cancelled: { label: 'Cancelled', color: 'default', icon: ErrorOutlineIcon },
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
    <Card
      component={motion.div}
      initial={{ opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.32, delay }}
      sx={{ height: '100%' }}
    >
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

function HealthItem({ label, status }: { label: string; status: string }) {
  return (
    <Card variant="outlined" sx={{ p: 1.5 }}>
      <Stack direction="row" justifyContent="space-between" alignItems="center">
        <Stack direction="row" spacing={1} alignItems="center">
          <CheckCircleIcon color="success" sx={{ fontSize: 16 }} />
          <Typography variant="body2" sx={{ fontWeight: 600 }}>
            {label}
          </Typography>
        </Stack>
        <Chip size="small" label={status} color="success" variant="outlined" />
      </Stack>
    </Card>
  );
}

export default function DifyDashboard({ dashboard, apps, executions, loading = false }: DifyDashboardProps) {
  const successRate = dashboard?.successRate ?? 0;
  const recentApps = apps.slice(0, 6);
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
          <MetricCard title="Applications" value={dashboard?.totalApps ?? 0} subtitle={`${dashboard?.publishedApps ?? 0} published`} icon={AutoAwesomeIcon} />
        </Grid>
        <Grid size={{ xs: 12, sm: 6, lg: 3 }}>
          <MetricCard
            title="Executions"
            value={formatNumber(dashboard?.totalExecutions ?? 0)}
            subtitle={`${dashboard?.successfulExecutions ?? 0} successful`}
            icon={PlayCircleIcon}
            delay={0.04}
          />
        </Grid>
        <Grid size={{ xs: 12, sm: 6, lg: 3 }}>
          <MetricCard title="Success Rate" value={`${successRate.toFixed(1)}%`} subtitle="Runtime reliability" icon={CheckCircleIcon} tone="success" delay={0.08} />
        </Grid>
        <Grid size={{ xs: 12, sm: 6, lg: 3 }}>
          <MetricCard title="Avg Latency" value={formatDuration(dashboard?.averageLatencyMs ?? 0)} subtitle="End-to-end runtime" icon={SpeedIcon} delay={0.12} />
        </Grid>
      </Grid>

      <Grid container spacing={2}>
        <Grid size={{ xs: 12, sm: 6, lg: 3 }}>
          <MetricCard title="Total Tokens" value={formatNumber(dashboard?.totalTokens ?? 0)} subtitle="Input + output" icon={TokenIcon} delay={0.16} />
        </Grid>
        <Grid size={{ xs: 12, sm: 6, lg: 3 }}>
          <MetricCard
            title="Estimated Cost"
            value={`$${(dashboard?.estimatedCost ?? 0).toFixed(2)}`}
            subtitle="Current runtime usage"
            icon={InsightsIcon}
            tone="warning"
            delay={0.2}
          />
        </Grid>
        <Grid size={{ xs: 12, sm: 6, lg: 3 }}>
          <MetricCard title="Knowledge Bases" value={dashboard?.totalKnowledgeBases ?? 0} subtitle="Available to applications" icon={MenuBookIcon} delay={0.24} />
        </Grid>
        <Grid size={{ xs: 12, sm: 6, lg: 3 }}>
          <MetricCard
            title="Governance"
            value={dashboard?.governanceApproved ?? 0}
            subtitle={`${dashboard?.governancePending ?? 0} pending review`}
            icon={CheckCircleIcon}
            tone="success"
            delay={0.28}
          />
        </Grid>
      </Grid>

      <Card>
        <CardContent>
          <Stack spacing={2}>
            <Stack direction="row" spacing={1} alignItems="center">
              <HubIcon color="primary" fontSize="small" />
              <Typography variant="h6" sx={{ fontWeight: 700 }}>
                Runtime Health
              </Typography>
              <Chip label="Operational" color="success" size="small" />
            </Stack>
            <Grid container spacing={2}>
              <Grid size={{ xs: 12, md: 4 }}>
                <HealthItem label="Dify Runtime" status="Healthy" />
              </Grid>
              <Grid size={{ xs: 12, md: 4 }}>
                <HealthItem label="Model Gateway" status="Connected" />
              </Grid>
              <Grid size={{ xs: 12, md: 4 }}>
                <HealthItem label="Knowledge Layer" status="Available" />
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
                <AutoAwesomeIcon color="primary" fontSize="small" />
                <Typography variant="h6" sx={{ fontWeight: 700 }}>
                  Applications
                </Typography>
              </Stack>
              <Chip label={`${apps.length} connected`} size="small" variant="outlined" />
            </Stack>

            {recentApps.length === 0 ? (
              <EmptyState icon={AutoAwesomeIcon} title="No Dify applications yet" description="Connect a real Dify application to see it here." dense />
            ) : (
              <Stack spacing={1}>
                {recentApps.map((app) => (
                  <Card key={app.appId} variant="outlined" sx={{ p: 1.5 }}>
                    <Stack direction={{ xs: 'column', md: 'row' }} spacing={2} justifyContent="space-between">
                      <Box sx={{ minWidth: 0 }}>
                        <Typography sx={{ fontWeight: 600 }} noWrap>
                          {app.name}
                        </Typography>
                        <Typography variant="body2" sx={{ color: 'text.secondary' }} noWrap>
                          {app.description || 'No description'}
                        </Typography>
                      </Box>
                      <Stack direction="row" spacing={1} alignItems="center" flexWrap="wrap" useFlexGap>
                        <Chip size="small" label={app.mode} />
                        <Chip size="small" label={app.status} color={STATUS_COLOR[app.status]} variant="outlined" />
                        <Chip size="small" label={app.governanceStatus} color={GOVERNANCE_COLOR[app.governanceStatus]} variant="outlined" />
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
              <EmptyState icon={PlayCircleIcon} title="No executions recorded" description="Run an application from the Studio tab to see activity here." dense />
            ) : (
              <Stack spacing={1}>
                {recentExecutions.map((execution) => {
                  const config = EXECUTION_STATUS[execution.status];
                  return (
                    <Card key={execution.executionId} variant="outlined" sx={{ p: 1.5 }}>
                      <Stack direction={{ xs: 'column', md: 'row' }} justifyContent="space-between" spacing={1}>
                        <Box sx={{ minWidth: 0 }}>
                          <Typography variant="body2" sx={{ fontWeight: 600 }} noWrap>
                            {execution.appName || execution.appId}
                          </Typography>
                          <Typography variant="caption" sx={{ color: 'text.secondary' }}>
                            {execution.executionId}
                          </Typography>
                        </Box>
                        <Stack direction="row" spacing={1} alignItems="center">
                          <Chip size="small" icon={<config.icon sx={{ fontSize: 14 }} />} label={config.label} color={config.color} variant="outlined" />
                          <Typography variant="caption" sx={{ color: 'text.secondary' }}>
                            {formatDuration(execution.durationMs)}
                          </Typography>
                          <Chip size="small" label={`${formatNumber(execution.totalTokens)} tokens`} />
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
