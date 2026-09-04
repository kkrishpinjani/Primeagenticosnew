'use client';

/**
 * CrewAI pillar — Insights (Sprint 22).
 *
 * Deterministic aggregation over real `AgentRun` rows — success rate and
 * average duration per crew and per agent. No LLM-judge scoring, no
 * simulated trend lines; same honesty precedent as the Evaluation Center.
 */

import * as React from 'react';
import { Box, Card, CardContent, Grid, LinearProgress, Stack, Typography } from '@mui/material';
import GroupsIcon from '@mui/icons-material/Groups';
import InsightsIcon from '@mui/icons-material/Insights';
import SmartToyIcon from '@mui/icons-material/SmartToy';

import { EmptyState } from '@/components/common/StateViews';
import type { UseCrewAiResult } from '@/hooks/useCrewAi';

function formatDuration(ms: number): string {
  if (!ms) return '—';
  return ms < 1000 ? `${Math.round(ms)} ms` : `${(ms / 1000).toFixed(2)} s`;
}

function InsightRow({ title, runs, successRate, avgDurationMs }: { title: string; runs: number; successRate: number; avgDurationMs: number }) {
  return (
    <Card variant="outlined">
      <CardContent>
        <Stack direction="row" justifyContent="space-between" alignItems="center">
          <Typography variant="subtitle2" noWrap>
            {title}
          </Typography>
          <Typography variant="caption" sx={{ color: 'text.secondary' }}>
            {runs} run{runs === 1 ? '' : 's'}
          </Typography>
        </Stack>
        <Box sx={{ mt: 1.25 }}>
          <Stack direction="row" justifyContent="space-between">
            <Typography variant="caption" sx={{ color: 'text.secondary' }}>
              Success rate
            </Typography>
            <Typography variant="caption" sx={{ fontWeight: 600 }}>
              {successRate.toFixed(1)}%
            </Typography>
          </Stack>
          <LinearProgress
            variant="determinate"
            value={successRate}
            color={successRate >= 80 ? 'success' : successRate >= 50 ? 'warning' : 'error'}
            sx={{ height: 6, borderRadius: 3, mt: 0.5 }}
          />
        </Box>
        <Typography variant="caption" sx={{ color: 'text.disabled', display: 'block', mt: 1 }}>
          Avg duration {formatDuration(avgDurationMs)}
        </Typography>
      </CardContent>
    </Card>
  );
}

export default function CrewAiInsights({ crewAi }: { crewAi: UseCrewAiResult }) {
  const { insights } = crewAi;

  if (!insights || (insights.perCrew.length === 0 && insights.perAgent.length === 0)) {
    return (
      <Card>
        <CardContent>
          <EmptyState icon={InsightsIcon} title="No execution data yet" description="Insights populate once crews have run at least once." dense />
        </CardContent>
      </Card>
    );
  }

  return (
    <Stack spacing={3}>
      <Box>
        <Stack direction="row" spacing={1} alignItems="center" sx={{ mb: 1.5 }}>
          <GroupsIcon color="primary" fontSize="small" />
          <Typography variant="h6" sx={{ fontWeight: 700 }}>
            By crew
          </Typography>
        </Stack>
        {insights.perCrew.length === 0 ? (
          <Typography variant="caption" sx={{ color: 'text.disabled' }}>
            No crew has run yet.
          </Typography>
        ) : (
          <Grid container spacing={2}>
            {insights.perCrew.map((c) => (
              <Grid key={c.crewId} size={{ xs: 12, sm: 6, lg: 4 }}>
                <InsightRow title={c.crewName} runs={c.runs} successRate={c.successRate} avgDurationMs={c.avgDurationMs} />
              </Grid>
            ))}
          </Grid>
        )}
      </Box>

      <Box>
        <Stack direction="row" spacing={1} alignItems="center" sx={{ mb: 1.5 }}>
          <SmartToyIcon color="primary" fontSize="small" />
          <Typography variant="h6" sx={{ fontWeight: 700 }}>
            By agent
          </Typography>
        </Stack>
        <Grid container spacing={2}>
          {insights.perAgent.map((a) => (
            <Grid key={a.agentId} size={{ xs: 12, sm: 6, lg: 4 }}>
              <InsightRow title={a.agentName} runs={a.runs} successRate={a.successRate} avgDurationMs={a.avgDurationMs} />
            </Grid>
          ))}
        </Grid>
      </Box>
    </Stack>
  );
}
