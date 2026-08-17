'use client';

import * as React from 'react';
import { Analytics, AttachMoney, CheckCircle, Speed, TrendingUp, Warning } from '@mui/icons-material';
import { Card, CardContent, Chip, Divider, Grid, LinearProgress, Paper, Stack, Table, TableBody, TableCell, TableHead, TableRow, Typography } from '@mui/material';

import { EmptyState } from '@/components/common/StateViews';
import type { PromptAnalytics as PromptAnalyticsRow } from '@/types/promptStudio';

interface PromptAnalyticsProps {
  analytics: PromptAnalyticsRow[];
}

function average(values: number[]) {
  if (!values.length) return 0;
  return values.reduce((sum, value) => sum + value, 0) / values.length;
}

export default function PromptAnalytics({ analytics }: PromptAnalyticsProps) {
  const averageLatency = average(analytics.map((item) => item.averageLatencyMs));
  const averageCost = average(analytics.map((item) => item.averageCost));
  const averageSuccess = average(analytics.map((item) => item.successRate));

  // Real, computed from the actual rows — not hardcoded placeholder labels.
  const topInsights = React.useMemo(() => {
    if (analytics.length === 0) return null;
    const byRating = [...analytics].sort((a, b) => b.userRating - a.userRating)[0];
    const byLatency = [...analytics].sort((a, b) => a.averageLatencyMs - b.averageLatencyMs)[0];
    const byCost = [...analytics].sort((a, b) => a.averageCost - b.averageCost)[0];
    const byExecutions = [...analytics].sort((a, b) => b.executions - a.executions)[0];
    return { byRating, byLatency, byCost, byExecutions };
  }, [analytics]);

  const recommendations = React.useMemo(() => {
    const items: string[] = [];
    const costly = analytics.filter((a) => a.averageCost > 0).sort((a, b) => b.averageCost - a.averageCost)[0];
    if (costly) items.push(`Review "${costly.promptName || costly.promptId}" — highest average cost`);
    const lowSuccess = analytics.filter((a) => a.successRate < 100 && a.executions > 0).sort((a, b) => a.successRate - b.successRate)[0];
    if (lowSuccess) items.push(`Investigate "${lowSuccess.promptName || lowSuccess.promptId}" — ${lowSuccess.successRate}% success rate`);
    const slow = [...analytics].sort((a, b) => b.averageLatencyMs - a.averageLatencyMs)[0];
    if (slow && slow.averageLatencyMs > 0) items.push(`Benchmark "${slow.promptName || slow.promptId}" — highest latency (${slow.averageLatencyMs} ms)`);
    return items;
  }, [analytics]);

  return (
    <Stack spacing={3}>
      <Grid container spacing={2}>
        <Grid size={{ xs: 12, md: 3 }}>
          <Paper sx={{ p: 3 }}>
            <Stack spacing={1}>
              <Analytics color="primary" />
              <Typography>Tracked Prompts</Typography>
              <Typography variant="h4">{analytics.length}</Typography>
            </Stack>
          </Paper>
        </Grid>
        <Grid size={{ xs: 12, md: 3 }}>
          <Paper sx={{ p: 3 }}>
            <Stack spacing={1}>
              <Speed color="warning" />
              <Typography>Avg Latency</Typography>
              <Typography variant="h4">{averageLatency.toFixed(0)} ms</Typography>
            </Stack>
          </Paper>
        </Grid>
        <Grid size={{ xs: 12, md: 3 }}>
          <Paper sx={{ p: 3 }}>
            <Stack spacing={1}>
              <AttachMoney color="success" />
              <Typography>Avg Cost</Typography>
              <Typography variant="h4">${averageCost.toFixed(4)}</Typography>
            </Stack>
          </Paper>
        </Grid>
        <Grid size={{ xs: 12, md: 3 }}>
          <Paper sx={{ p: 3 }}>
            <Stack spacing={1}>
              <CheckCircle color="primary" />
              <Typography>Success Rate</Typography>
              <Typography variant="h4">{averageSuccess.toFixed(1)}%</Typography>
            </Stack>
          </Paper>
        </Grid>
      </Grid>

      <Card>
        <CardContent>
          <Typography variant="h6">Prompt Performance</Typography>
          <Divider sx={{ my: 2 }} />
          {analytics.length === 0 ? (
            <EmptyState title="No analytics yet" description="Execute or test a prompt in the Playground to start collecting real usage data." dense />
          ) : (
            <Table>
              <TableHead>
                <TableRow>
                  <TableCell>Prompt</TableCell>
                  <TableCell>Executions</TableCell>
                  <TableCell>Latency</TableCell>
                  <TableCell>Cost</TableCell>
                  <TableCell>Tokens</TableCell>
                  <TableCell>Success</TableCell>
                  <TableCell>Rating</TableCell>
                </TableRow>
              </TableHead>
              <TableBody>
                {analytics.map((item) => (
                  <TableRow key={item.promptId} hover>
                    <TableCell>{item.promptName || item.promptId}</TableCell>
                    <TableCell>{item.executions}</TableCell>
                    <TableCell>{item.averageLatencyMs} ms</TableCell>
                    <TableCell>${item.averageCost}</TableCell>
                    <TableCell>{item.averageTokens}</TableCell>
                    <TableCell>
                      <Stack spacing={1}>
                        <LinearProgress variant="determinate" value={item.successRate} />
                        <Typography variant="caption">{item.successRate}%</Typography>
                      </Stack>
                    </TableCell>
                    <TableCell>
                      <Chip label={item.userRating} color={item.userRating >= 4 ? 'success' : 'warning'} />
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>

      <Grid container spacing={2}>
        <Grid size={{ xs: 12, md: 6 }}>
          <Paper sx={{ p: 3 }}>
            <Stack spacing={2}>
              <TrendingUp color="success" />
              <Typography variant="h6">Top Insights</Typography>
              {topInsights ? (
                <>
                  <Chip label={`Highest rated: ${topInsights.byRating.promptName || topInsights.byRating.promptId} (${topInsights.byRating.userRating})`} />
                  <Chip label={`Lowest latency: ${topInsights.byLatency.promptName || topInsights.byLatency.promptId} (${topInsights.byLatency.averageLatencyMs} ms)`} />
                  <Chip label={`Lowest cost: ${topInsights.byCost.promptName || topInsights.byCost.promptId} ($${topInsights.byCost.averageCost})`} />
                  <Chip label={`Most executed: ${topInsights.byExecutions.promptName || topInsights.byExecutions.promptId} (${topInsights.byExecutions.executions})`} />
                </>
              ) : (
                <Typography variant="body2" color="text.secondary">
                  No executions recorded yet.
                </Typography>
              )}
            </Stack>
          </Paper>
        </Grid>
        <Grid size={{ xs: 12, md: 6 }}>
          <Paper sx={{ p: 3 }}>
            <Stack spacing={2}>
              <Warning color="warning" />
              <Typography variant="h6">Recommendations</Typography>
              {recommendations.length > 0 ? (
                recommendations.map((rec) => <Chip key={rec} label={rec} />)
              ) : (
                <Typography variant="body2" color="text.secondary">
                  Nothing to flag yet — recommendations appear once prompts have real execution history.
                </Typography>
              )}
            </Stack>
          </Paper>
        </Grid>
      </Grid>
    </Stack>
  );
}
