'use client';

import * as React from 'react';
import { EmojiEvents, Leaderboard, MilitaryTech } from '@mui/icons-material';
import {
  Box,
  Card,
  CardContent,
  Chip,
  Divider,
  Grid,
  Paper,
  Stack,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableRow,
  Typography,
} from '@mui/material';

import { EmptyState } from '@/components/common/StateViews';
import { TREND_ICON, TREND_TONE, scoreTone } from '@/components/evaluation/evaluationMeta';
import type { LeaderboardEntry } from '@/types/evaluation';

interface EvaluationLeaderboardProps {
  entries: LeaderboardEntry[];
}

function medalColor(rank: number): 'warning' | 'default' | 'secondary' {
  if (rank === 1) return 'warning';
  if (rank === 2) return 'default';
  return 'secondary';
}

const LEADERBOARD_SCOPE = [
  'Models',
  'Prompt Versions',
  'Benchmarks',
  'Experiments',
  'Agent Workflows',
  'RAG Pipelines',
  'Safety Evaluations',
  'Enterprise Test Suites',
];

export default function EvaluationLeaderboard({ entries }: EvaluationLeaderboardProps) {
  const topThree = React.useMemo(
    () => [...entries].sort((a, b) => b.score - a.score).slice(0, 3),
    [entries],
  );
  const averageScore =
    entries.length === 0 ? 0 : entries.reduce((sum, e) => sum + e.score, 0) / entries.length;

  return (
    <Stack spacing={3}>
      <Box display="flex" justifyContent="space-between" alignItems="center" flexWrap="wrap" gap={1.5}>
        <Box>
          <Typography variant="h6">Evaluation Leaderboard</Typography>
          <Typography variant="body2" color="text.secondary">
            Models, prompt versions, benchmarks and experiments, ranked by real evaluation results.
          </Typography>
        </Box>
        <Chip icon={<Leaderboard />} label="Rankings" color="primary" />
      </Box>

      <Grid container spacing={2}>
        <Grid size={{ xs: 12, md: 4 }}>
          <Paper sx={{ p: 2.5 }}>
            <Typography variant="h4" sx={{ fontWeight: 750 }}>
              {entries.length}
            </Typography>
            <Typography variant="body2" color="text.secondary">
              Ranked entries
            </Typography>
          </Paper>
        </Grid>
        <Grid size={{ xs: 12, md: 4 }}>
          <Paper sx={{ p: 2.5 }}>
            <Typography variant="h4" sx={{ fontWeight: 750 }}>
              {averageScore.toFixed(1)}
            </Typography>
            <Typography variant="body2" color="text.secondary">
              Average score
            </Typography>
          </Paper>
        </Grid>
        <Grid size={{ xs: 12, md: 4 }}>
          <Paper sx={{ p: 2.5 }}>
            <Typography variant="h4" sx={{ fontWeight: 750 }}>
              {(topThree[0]?.score ?? 0).toFixed(1)}
            </Typography>
            <Typography variant="body2" color="text.secondary">
              Best score
            </Typography>
          </Paper>
        </Grid>
      </Grid>

      <Card>
        <CardContent>
          <Typography variant="h6" sx={{ mb: 1.5 }}>
            Top Performers
          </Typography>
          <Divider sx={{ mb: 1.5 }} />
          {topThree.length === 0 ? (
            <EmptyState
              title="No rankings yet"
              description="Run and complete an evaluation to see models, prompts and benchmarks ranked here."
            />
          ) : (
            <Grid container spacing={2}>
              {topThree.map((entry) => (
                <Grid key={`${entry.category}-${entry.name}`} size={{ xs: 12, md: 4 }}>
                  <Paper sx={{ p: 3 }}>
                    <Stack spacing={1.5} alignItems="center">
                      <MilitaryTech color="warning" fontSize="large" />
                      <Typography variant="h5">#{entry.rank}</Typography>
                      <Typography fontWeight={700} align="center" noWrap sx={{ maxWidth: '100%' }}>
                        {entry.name}
                      </Typography>
                      <Chip label={entry.category} size="small" variant="outlined" />
                      <Chip
                        color={scoreTone(entry.score)}
                        icon={<EmojiEvents />}
                        label={entry.score.toFixed(2)}
                      />
                    </Stack>
                  </Paper>
                </Grid>
              ))}
            </Grid>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardContent>
          <Typography variant="h6" sx={{ mb: 1.5 }}>
            Rankings
          </Typography>
          <Divider sx={{ mb: 1.5 }} />
          {entries.length === 0 ? (
            <EmptyState dense title="Nothing ranked yet" description="Rankings populate as evaluations complete." />
          ) : (
            <Table size="small">
              <TableHead>
                <TableRow>
                  <TableCell>Rank</TableCell>
                  <TableCell>Name</TableCell>
                  <TableCell>Category</TableCell>
                  <TableCell>Score</TableCell>
                  <TableCell>Trend</TableCell>
                </TableRow>
              </TableHead>
              <TableBody>
                {entries.map((entry) => {
                  const TrendIcon = TREND_ICON[entry.trend];
                  return (
                    <TableRow key={`${entry.category}-${entry.name}`} hover>
                      <TableCell>
                        <Chip size="small" label={`#${entry.rank}`} color={medalColor(entry.rank)} />
                      </TableCell>
                      <TableCell>
                        <Typography fontWeight={650}>{entry.name}</Typography>
                      </TableCell>
                      <TableCell>{entry.category}</TableCell>
                      <TableCell>{entry.score.toFixed(2)}</TableCell>
                      <TableCell>
                        <TrendIcon fontSize="small" color={TREND_TONE[entry.trend]} />
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>

      <Paper sx={{ p: 3 }}>
        <Typography variant="h6" gutterBottom>
          Leaderboard Scope
        </Typography>
        <Stack direction="row" spacing={1} flexWrap="wrap" useFlexGap>
          {LEADERBOARD_SCOPE.map((category) => (
            <Chip key={category} label={category} />
          ))}
        </Stack>
      </Paper>
    </Stack>
  );
}
