'use client';

/**
 * DSPy pillar — Insights / Program Performance tab (Sprint 23).
 *
 * Real per-program aggregates over `DspyExecution` rows
 * (`dspy_dashboard_service.insights`) — runs, success rate, average
 * duration and best evaluation score, side by side across every program.
 */

import * as React from 'react';
import { Box, Card, CardContent, Chip, Stack, Table, TableBody, TableCell, TableContainer, TableHead, TableRow, Typography } from '@mui/material';
import InsightsIcon from '@mui/icons-material/Insights';
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip as RTooltip, XAxis, YAxis } from 'recharts';

import { EmptyState } from '@/components/common/StateViews';
import type { UseDspyResult } from '@/hooks/useDspy';

export default function DspyInsights({ dspy }: { dspy: UseDspyResult }) {
  const perProgram = dspy.insights?.perProgram ?? [];

  if (perProgram.length === 0) {
    return <EmptyState icon={InsightsIcon} title="No performance data yet" description="Insights appear here once at least one program has been executed." dense />;
  }

  const chartData = perProgram.map((p) => ({ name: p.programName, successRate: p.successRate, bestScore: p.bestScore ?? 0 }));

  return (
    <Stack spacing={2.5}>
      <Card variant="outlined" sx={{ p: 2 }}>
        <Typography variant="subtitle2" sx={{ fontWeight: 700, mb: 1 }}>
          Success rate vs. best evaluation score
        </Typography>
        <Box sx={{ height: 240 }}>
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={chartData}>
              <CartesianGrid strokeDasharray="3 3" opacity={0.2} />
              <XAxis dataKey="name" fontSize={11} interval={0} angle={-15} textAnchor="end" height={50} />
              <YAxis domain={[0, 100]} fontSize={11} />
              <RTooltip />
              <Bar dataKey="successRate" fill="var(--mui-palette-primary-main, #6366f1)" radius={[4, 4, 0, 0]} name="Success %" />
              <Bar dataKey="bestScore" fill="var(--mui-palette-secondary-main, #ec4899)" radius={[4, 4, 0, 0]} name="Best score" />
            </BarChart>
          </ResponsiveContainer>
        </Box>
      </Card>

      <Card>
        <CardContent>
          <TableContainer>
            <Table size="small">
              <TableHead>
                <TableRow>
                  <TableCell>Program</TableCell>
                  <TableCell>Module</TableCell>
                  <TableCell align="right">Version</TableCell>
                  <TableCell align="right">Runs</TableCell>
                  <TableCell align="right">Success rate</TableCell>
                  <TableCell align="right">Avg duration</TableCell>
                  <TableCell align="right">Best score</TableCell>
                </TableRow>
              </TableHead>
              <TableBody>
                {perProgram.map((p) => (
                  <TableRow key={p.programId} hover>
                    <TableCell sx={{ fontWeight: 600 }}>{p.programName}</TableCell>
                    <TableCell>
                      <Chip size="small" variant="outlined" label={p.moduleType} />
                    </TableCell>
                    <TableCell align="right">v{p.version}</TableCell>
                    <TableCell align="right">{p.runs}</TableCell>
                    <TableCell align="right">{p.successRate.toFixed(1)}%</TableCell>
                    <TableCell align="right">{p.avgDurationMs ? `${(p.avgDurationMs / 1000).toFixed(2)}s` : '—'}</TableCell>
                    <TableCell align="right">{p.bestScore != null ? p.bestScore.toFixed(1) : '—'}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </TableContainer>
        </CardContent>
      </Card>
    </Stack>
  );
}
