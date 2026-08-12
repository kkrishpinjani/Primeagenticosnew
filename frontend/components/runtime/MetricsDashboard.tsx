'use client';

import {
  Box,
  Card,
  CardContent,
  Chip,
  Grid,
  LinearProgress,
  Skeleton,
  Stack,
  Tooltip,
  Typography,
} from '@mui/material';
import { motion } from 'framer-motion';
import {
  Bar,
  BarChart,
  Cell,
  ResponsiveContainer,
  Tooltip as ChartTooltip,
  XAxis,
} from 'recharts';

import { formatDuration } from '@/components/runtime/runtimeMeta';
import type { RuntimeMetrics } from '@/types/runtime';

export interface MetricsDashboardProps {
  metrics: RuntimeMetrics | null;
  loading?: boolean;
}

interface Tile {
  label: string;
  value: string | number;
  hint: string;
  tone?: 'success' | 'warning' | 'error';
}

/**
 * Runtime KPIs.
 *
 * The status breakdown is a chart rather than six more tiles because the useful
 * question is proportional — "how much of the recent load failed?" — not the
 * absolute count of each state.
 */
export default function MetricsDashboard({ metrics, loading }: MetricsDashboardProps) {
  if (loading || !metrics) {
    return (
      <Grid container spacing={2.5}>
        {Array.from({ length: 10 }).map((_, i) => (
          <Grid key={i} size={{ xs: 6, sm: 4, md: 3, lg: 2.4 }}>
            <Skeleton variant="rounded" height={104} />
          </Grid>
        ))}
      </Grid>
    );
  }

  const successTone: Tile['tone'] =
    metrics.successRate >= 90 ? 'success' : metrics.successRate >= 60 ? 'warning' : 'error';

  const tiles: Tile[] = [
    {
      label: 'Running',
      value: metrics.runningExecutions,
      hint: 'Executions currently walking their graph',
    },
    {
      label: 'Waiting',
      value: metrics.waitingExecutions + metrics.queuedExecutions,
      hint: 'Parked on an approval gate or paused by an operator',
    },
    {
      label: 'Success rate',
      value: `${metrics.successRate}%`,
      hint: 'Completed as a share of all finished runs',
      tone: successTone,
    },
    {
      label: 'Avg duration',
      value: formatDuration(metrics.averageExecutionMs),
      hint: 'Mean wall-clock time across recorded runs',
    },
    {
      label: 'Throughput',
      value: metrics.workflowThroughput,
      hint: 'Executions started in the last hour',
    },
    {
      label: 'Pending approvals',
      value: metrics.pendingApprovals,
      hint: 'Human decisions currently blocking work',
      tone: metrics.pendingApprovals > 0 ? 'warning' : undefined,
    },
    {
      label: 'Token usage',
      value: metrics.tokenUsage.toLocaleString(),
      hint: 'LLM tokens consumed across all recorded executions',
    },
    {
      label: 'Tool calls',
      value: metrics.toolInvocations.toLocaleString(),
      hint: 'Tool invocations made across all recorded executions',
    },
    {
      label: 'Memory indexed',
      value: metrics.memoryStore?.available
        ? `${metrics.memoryStore.coverage}%`
        : 'n/a',
      // Unembedded records are invisible to retrieval, so a dip here is the
      // usual explanation for an agent that suddenly "forgets".
      hint: metrics.memoryStore?.available
        ? `${metrics.memoryStore.embedded} of ${metrics.memoryStore.total} memories embedded and retrievable`
        : 'Memory service unavailable',
      tone:
        metrics.memoryStore?.available && metrics.memoryStore.coverage < 100
          ? 'warning'
          : undefined,
    },
    {
      label: 'Estimated cost',
      // A local provider has no per-token price, so a dollar figure would be
      // fiction. Say "local" instead of showing a confident $0.00.
      value:
        metrics.costPer1kTokens > 0
          ? `$${metrics.estimatedCost.toFixed(2)}`
          : 'local',
      hint:
        metrics.costPer1kTokens > 0
          ? `At $${metrics.costPer1kTokens.toFixed(4)} per 1,000 tokens`
          : 'Running on a local model — set LLM_COST_PER_1K_TOKENS to cost a metered API',
    },
  ];

  const breakdown = [
    { name: 'Completed', value: metrics.completedExecutions, fill: 'var(--mui-palette-success-main)' },
    { name: 'Failed', value: metrics.failedExecutions, fill: 'var(--mui-palette-error-main)' },
    { name: 'Cancelled', value: metrics.cancelledExecutions, fill: 'var(--mui-palette-grey-500)' },
    { name: 'Running', value: metrics.runningExecutions, fill: 'var(--mui-palette-primary-main)' },
    { name: 'Waiting', value: metrics.waitingExecutions, fill: 'var(--mui-palette-warning-main)' },
  ];

  const hasRuns = breakdown.some((b) => b.value > 0);

  return (
    <Stack spacing={2.5}>
      <Grid container spacing={2.5}>
        {tiles.map((tile, i) => (
          <Grid key={tile.label} size={{ xs: 6, sm: 4, md: 3, lg: 2.4 }}>
            <Card
              component={motion.div}
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.3, delay: i * 0.04 }}
              sx={{ height: '100%' }}
            >
              <CardContent sx={{ p: 2 }}>
                <Tooltip title={tile.hint}>
                  <Typography variant="caption" sx={{ color: 'text.secondary' }}>
                    {tile.label}
                  </Typography>
                </Tooltip>
                <Typography
                  variant="h5"
                  sx={{
                    fontWeight: 750,
                    mt: 0.5,
                    color: tile.tone ? `${tile.tone}.main` : 'text.primary',
                  }}
                >
                  {tile.value}
                </Typography>
              </CardContent>
            </Card>
          </Grid>
        ))}
      </Grid>

      <Grid container spacing={2.5}>
        <Grid size={{ xs: 12, md: 7 }}>
          <Card sx={{ height: '100%' }}>
            <CardContent>
              <Typography variant="h6" sx={{ mb: 1.5 }}>
                Execution outcomes
              </Typography>
              {!hasRuns ? (
                <Typography variant="body2" sx={{ color: 'text.secondary', py: 4 }}>
                  No executions recorded yet.
                </Typography>
              ) : (
                <Box sx={{ height: 200 }}>
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={breakdown} margin={{ top: 8, right: 8, bottom: 0, left: 8 }}>
                      <XAxis
                        dataKey="name"
                        tickLine={false}
                        axisLine={false}
                        tick={{ fontSize: 11, fill: 'var(--mui-palette-text-secondary)' }}
                      />
                      <ChartTooltip
                        cursor={{ fill: 'var(--mui-palette-action-hover)' }}
                        contentStyle={{
                          background: 'var(--mui-palette-background-paper)',
                          border: '1px solid var(--mui-palette-divider)',
                          borderRadius: 8,
                          fontSize: 12,
                        }}
                      />
                      <Bar dataKey="value" radius={[6, 6, 0, 0]} maxBarSize={52}>
                        {breakdown.map((entry) => (
                          <Cell key={entry.name} fill={entry.fill} />
                        ))}
                      </Bar>
                    </BarChart>
                  </ResponsiveContainer>
                </Box>
              )}
            </CardContent>
          </Card>
        </Grid>

        <Grid size={{ xs: 12, md: 5 }}>
          <Card sx={{ height: '100%' }}>
            <CardContent>
              <Typography variant="h6" sx={{ mb: 2 }}>
                Host resources
              </Typography>
              <Stack spacing={2}>
                {[
                  { label: 'CPU', value: metrics.cpu },
                  { label: 'Memory', value: metrics.memory },
                ].map((r) => (
                  <Box key={r.label}>
                    <Stack direction="row" justifyContent="space-between" sx={{ mb: 0.5 }}>
                      <Typography variant="caption" sx={{ color: 'text.secondary' }}>
                        {r.label}
                      </Typography>
                      <Typography variant="caption" sx={{ fontWeight: 650 }}>
                        {Math.round(r.value)}%
                      </Typography>
                    </Stack>
                    <LinearProgress
                      variant="determinate"
                      value={Math.min(r.value, 100)}
                      color={r.value > 85 ? 'error' : r.value > 65 ? 'warning' : 'primary'}
                    />
                  </Box>
                ))}

                <Stack direction="row" spacing={1} flexWrap="wrap" useFlexGap sx={{ pt: 0.5 }}>
                  <Chip size="small" variant="outlined" label={`Queue ${metrics.queueDepth}`} />
                  <Chip
                    size="small"
                    variant="outlined"
                    label={`${metrics.agentThroughput} agent(s) running`}
                  />
                  <Chip
                    size="small"
                    variant="outlined"
                    label={`${metrics.totalExecutions} total runs`}
                  />
                </Stack>
              </Stack>
            </CardContent>
          </Card>
        </Grid>
      </Grid>
    </Stack>
  );
}
