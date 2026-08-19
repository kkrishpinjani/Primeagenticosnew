'use client';

import * as React from 'react';
import { AttachMoney, BarChart, Savings, TrendingUp } from '@mui/icons-material';
import {
  Box,
  Card,
  CardContent,
  Chip,
  Divider,
  Grid,
  LinearProgress,
  Paper,
  Skeleton,
  Stack,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableRow,
  Typography,
} from '@mui/material';

import { EmptyState } from '@/components/common/StateViews';
import type { CostMetric, TokenMetric } from '@/types/observability';

interface CostAnalyticsProps {
  costs: CostMetric[];
  tokens: TokenMetric[];
  loading: boolean;
}

const INSIGHTS = [
  'Monitor high-cost models',
  'Increase prompt cache utilization',
  'Optimize large prompts',
  'Use smaller models for simple tasks',
  'Review token-heavy workflows',
];

export default function CostAnalytics({ costs, tokens, loading }: CostAnalyticsProps) {
  const totalCost = React.useMemo(() => costs.reduce((sum, c) => sum + c.totalCost, 0), [costs]);
  const cachedTokens = React.useMemo(() => costs.reduce((sum, c) => sum + c.cachedTokens, 0), [costs]);
  // From `tokens` (backed by `AgentRun.tokens_used`, recorded on every run ever),
  // not `costs`' input/output split (backed by `prompt_tokens`/`completion_tokens`,
  // only recorded going forward) — the split is 0 on historical runs, but the
  // total they actually used never was, so the KPI must not depend on the split.
  const totalTokens = React.useMemo(() => tokens.reduce((sum, t) => sum + t.totalTokens, 0), [tokens]);
  const averageCost = costs.length === 0 ? 0 : totalCost / costs.length;

  return (
    <Stack spacing={3}>
      <Box display="flex" justifyContent="space-between" alignItems="center" flexWrap="wrap" gap={1.5}>
        <Box>
          <Typography variant="h6">Cost Analytics</Typography>
          <Typography variant="body2" color="text.secondary">
            Token spend by provider and model, aggregated from every real LLM call.
          </Typography>
        </Box>
        <Chip icon={<BarChart />} label="AI FinOps" color="primary" />
      </Box>

      <Grid container spacing={2}>
        <Grid size={{ xs: 12, sm: 6, md: 3 }}>
          <Paper sx={{ p: 2.5 }}>
            <Stack spacing={1}>
              <AttachMoney color="success" />
              <Typography variant="body2" color="text.secondary">
                Total cost
              </Typography>
              <Typography variant="h4" sx={{ fontWeight: 750 }}>
                ${totalCost.toFixed(4)}
              </Typography>
            </Stack>
          </Paper>
        </Grid>
        <Grid size={{ xs: 12, sm: 6, md: 3 }}>
          <Paper sx={{ p: 2.5 }}>
            <Stack spacing={1}>
              <TrendingUp color="primary" />
              <Typography variant="body2" color="text.secondary">
                Total tokens
              </Typography>
              <Typography variant="h4" sx={{ fontWeight: 750 }}>
                {totalTokens.toLocaleString()}
              </Typography>
            </Stack>
          </Paper>
        </Grid>
        <Grid size={{ xs: 12, sm: 6, md: 3 }}>
          <Paper sx={{ p: 2.5 }}>
            <Stack spacing={1}>
              <Savings color="warning" />
              <Typography variant="body2" color="text.secondary">
                Cached tokens
              </Typography>
              <Typography variant="h4" sx={{ fontWeight: 750 }}>
                {cachedTokens.toLocaleString()}
              </Typography>
            </Stack>
          </Paper>
        </Grid>
        <Grid size={{ xs: 12, sm: 6, md: 3 }}>
          <Paper sx={{ p: 2.5 }}>
            <Stack spacing={1}>
              <TrendingUp color="secondary" />
              <Typography variant="body2" color="text.secondary">
                Avg cost / model
              </Typography>
              <Typography variant="h4" sx={{ fontWeight: 750 }}>
                ${averageCost.toFixed(4)}
              </Typography>
            </Stack>
          </Paper>
        </Grid>
      </Grid>

      <Card>
        <CardContent>
          <Typography variant="h6" sx={{ mb: 1.5 }}>
            Cost by model
          </Typography>
          <Divider sx={{ mb: 1.5 }} />
          {loading ? (
            <Skeleton variant="rounded" height={80} />
          ) : costs.length === 0 ? (
            <EmptyState dense title="No cost data yet" description="Run an agent to start tracking token spend." />
          ) : (
            <Table size="small">
              <TableHead>
                <TableRow>
                  <TableCell>Provider</TableCell>
                  <TableCell>Model</TableCell>
                  <TableCell>Input</TableCell>
                  <TableCell>Output</TableCell>
                  <TableCell>Cached</TableCell>
                  <TableCell>Cost</TableCell>
                </TableRow>
              </TableHead>
              <TableBody>
                {costs.map((metric) => (
                  <TableRow key={`${metric.provider}-${metric.model}`}>
                    <TableCell>
                      <Chip size="small" label={metric.provider} />
                    </TableCell>
                    <TableCell>{metric.model}</TableCell>
                    <TableCell>{metric.inputTokens.toLocaleString()}</TableCell>
                    <TableCell>{metric.outputTokens.toLocaleString()}</TableCell>
                    <TableCell>{metric.cachedTokens.toLocaleString()}</TableCell>
                    <TableCell>${metric.totalCost.toFixed(4)}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardContent>
          <Typography variant="h6" sx={{ mb: 1.5 }}>
            Token analytics
          </Typography>
          <Divider sx={{ mb: 1.5 }} />
          {tokens.length === 0 ? (
            <EmptyState dense title="No token data yet" description="Token usage by model appears here once agents run." />
          ) : (
            <Table size="small">
              <TableHead>
                <TableRow>
                  <TableCell>Model</TableCell>
                  <TableCell>Prompt</TableCell>
                  <TableCell>Completion</TableCell>
                  <TableCell>Total</TableCell>
                  <TableCell>Utilization</TableCell>
                </TableRow>
              </TableHead>
              <TableBody>
                {tokens.map((token) => {
                  const utilization = totalTokens === 0 ? 0 : (token.totalTokens / totalTokens) * 100;
                  return (
                    <TableRow key={token.model}>
                      <TableCell>{token.model}</TableCell>
                      <TableCell>{token.promptTokens.toLocaleString()}</TableCell>
                      <TableCell>{token.completionTokens.toLocaleString()}</TableCell>
                      <TableCell>{token.totalTokens.toLocaleString()}</TableCell>
                      <TableCell sx={{ minWidth: 140 }}>
                        <Stack spacing={0.5}>
                          <LinearProgress variant="determinate" value={Math.min(utilization, 100)} />
                          <Typography variant="caption" color="text.secondary">
                            {utilization.toFixed(1)}%
                          </Typography>
                        </Stack>
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>

      <Paper sx={{ p: 2.5 }}>
        <Typography variant="h6" gutterBottom>
          AI cost insights
        </Typography>
        <Stack direction="row" spacing={1} flexWrap="wrap" useFlexGap>
          {INSIGHTS.map((label) => (
            <Chip key={label} label={label} variant="outlined" />
          ))}
        </Stack>
      </Paper>
    </Stack>
  );
}
