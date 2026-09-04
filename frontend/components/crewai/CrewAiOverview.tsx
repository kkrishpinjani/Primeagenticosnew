'use client';

/**
 * CrewAI pillar — executive overview (Sprint 22).
 *
 * Every number here is sourced from real rows: `Crew`/`CrewMember`/`CrewTask`
 * counts and `AgentRun` execution history (the platform's single execution
 * ledger, shared with Agent Studio and Observability), plus a genuine probe
 * of the `.venv-crewai` sidecar's availability — never a fabricated metric.
 */

import * as React from 'react';
import { Box, Card, CardContent, Chip, Grid, Skeleton, Stack, Typography } from '@mui/material';
import CheckCircleIcon from '@mui/icons-material/CheckCircle';
import ErrorOutlineIcon from '@mui/icons-material/ErrorOutline';
import GroupsIcon from '@mui/icons-material/Groups';
import HubIcon from '@mui/icons-material/Hub';
import PlayCircleIcon from '@mui/icons-material/PlayCircle';
import SpeedIcon from '@mui/icons-material/Speed';
import AssignmentIcon from '@mui/icons-material/Assignment';
import type { SvgIconComponent } from '@mui/icons-material';
import { motion } from 'framer-motion';

import { EmptyState } from '@/components/common/StateViews';
import type { CrewAiDashboard as CrewAiDashboardStats } from '@/types/crewai';

interface CrewAiOverviewProps {
  dashboard: CrewAiDashboardStats | null;
  loading?: boolean;
  onOpenConsole?: () => void;
}

function formatNumber(value: number): string {
  return new Intl.NumberFormat('en-US', {
    notation: value >= 1000 ? 'compact' : 'standard',
    maximumFractionDigits: 1,
  }).format(value);
}

function formatDuration(ms: number): string {
  if (!ms) return '—';
  return ms < 1000 ? `${Math.round(ms)} ms` : `${(ms / 1000).toFixed(2)} s`;
}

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

export default function CrewAiOverview({ dashboard, loading = false }: CrewAiOverviewProps) {
  const engine = dashboard?.engine;
  const recentRuns = dashboard?.recentRuns ?? [];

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
          <MetricCard title="Crews" value={dashboard?.totalCrews ?? 0} subtitle="Multi-agent teams" icon={GroupsIcon} />
        </Grid>
        <Grid size={{ xs: 12, sm: 6, lg: 3 }}>
          <MetricCard title="Agents in crews" value={dashboard?.totalAgents ?? 0} subtitle="Distinct crew members" icon={HubIcon} delay={0.04} />
        </Grid>
        <Grid size={{ xs: 12, sm: 6, lg: 3 }}>
          <MetricCard title="Task templates" value={dashboard?.totalTasks ?? 0} subtitle="Configured in the Console" icon={AssignmentIcon} delay={0.08} />
        </Grid>
        <Grid size={{ xs: 12, sm: 6, lg: 3 }}>
          <MetricCard
            title="Executions"
            value={formatNumber(dashboard?.totalExecutions ?? 0)}
            subtitle={`${dashboard?.executionsToday ?? 0} today`}
            icon={PlayCircleIcon}
            delay={0.12}
          />
        </Grid>
      </Grid>

      <Grid container spacing={2}>
        <Grid size={{ xs: 12, sm: 6, lg: 3 }}>
          <MetricCard title="Success Rate" value={`${(dashboard?.successRate ?? 0).toFixed(1)}%`} subtitle="Across every crew run" icon={CheckCircleIcon} tone="success" delay={0.16} />
        </Grid>
        <Grid size={{ xs: 12, sm: 6, lg: 3 }}>
          <MetricCard
            title="CrewAI engine"
            value={engine?.available ? 'Available' : 'Unavailable'}
            subtitle={engine?.version ? `v${engine.version}` : engine?.detail || 'Sidecar not probed yet'}
            icon={SpeedIcon}
            tone={engine?.available ? 'success' : 'warning'}
            delay={0.2}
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
              <Chip
                label={engine?.available ? 'Sidecar Operational' : 'Sidecar Unavailable'}
                color={engine?.available ? 'success' : 'warning'}
                size="small"
              />
            </Stack>
            <Typography variant="body2" sx={{ color: 'text.secondary' }}>
              {engine?.detail ||
                'The native orchestrator always runs; the real CrewAI library runs in an isolated sidecar process and is probed live.'}
            </Typography>
          </Stack>
        </CardContent>
      </Card>

      <Card>
        <CardContent>
          <Stack spacing={2}>
            <Stack direction="row" spacing={1} alignItems="center">
              <PlayCircleIcon color="primary" fontSize="small" />
              <Typography variant="h6" sx={{ fontWeight: 700 }}>
                Recent Runs
              </Typography>
            </Stack>

            {recentRuns.length === 0 ? (
              <EmptyState icon={PlayCircleIcon} title="No crew runs yet" description="Execute a crew from the Console to see activity here." dense />
            ) : (
              <Stack spacing={1}>
                {recentRuns.map((run) => (
                  <Card key={run.runId} variant="outlined" sx={{ p: 1.5 }}>
                    <Stack direction={{ xs: 'column', md: 'row' }} justifyContent="space-between" spacing={1}>
                      <Box sx={{ minWidth: 0 }}>
                        <Typography variant="body2" sx={{ fontWeight: 600 }} noWrap>
                          {run.crewName ?? run.crewId ?? 'Unknown crew'} — {run.agentName}
                        </Typography>
                        <Typography variant="caption" sx={{ color: 'text.secondary' }}>
                          {new Date(run.createdAt).toLocaleString()}
                        </Typography>
                      </Box>
                      <Stack direction="row" spacing={1} alignItems="center">
                        <Chip
                          size="small"
                          icon={run.success ? <CheckCircleIcon sx={{ fontSize: 14 }} /> : <ErrorOutlineIcon sx={{ fontSize: 14 }} />}
                          label={run.success ? 'Succeeded' : 'Failed'}
                          color={run.success ? 'success' : 'error'}
                          variant="outlined"
                        />
                        <Typography variant="caption" sx={{ color: 'text.secondary' }}>
                          {formatDuration(run.durationMs)}
                        </Typography>
                      </Stack>
                    </Stack>
                  </Card>
                ))}
              </Stack>
            )}
          </Stack>
        </CardContent>
      </Card>
    </Stack>
  );
}
