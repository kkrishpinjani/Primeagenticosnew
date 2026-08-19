'use client';

import * as React from 'react';
import {
  AttachMoney,
  AutoFixHigh,
  CheckCircle,
  CompareArrows,
  Psychology,
  Speed,
  TrendingUp,
} from '@mui/icons-material';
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
import { MONO_STACK } from '@/theme/theme';
import { scoreTone } from '@/components/evaluation/evaluationMeta';
import type { EvaluationRun, QualityScorecard } from '@/types/evaluation';

interface PromptComparisonProps {
  runs: EvaluationRun[];
  scorecards: QualityScorecard[];
}

interface PromptSummary {
  promptVersion: string;
  evaluations: number;
  averageAccuracy: number;
  averageFaithfulness: number;
  averageLatency: number;
  averageCost: number;
  passRate: number;
  overallScore: number;
}

function average(values: number[]): number {
  return values.length === 0 ? 0 : values.reduce((sum, v) => sum + v, 0) / values.length;
}

export default function PromptComparison({ runs, scorecards }: PromptComparisonProps) {
  const summaries = React.useMemo<PromptSummary[]>(() => {
    const grouped = new Map<string, EvaluationRun[]>();
    runs
      .filter((r) => r.status === 'Completed' && r.promptVersion)
      .forEach((run) => {
        const version = run.promptVersion as string;
        if (!grouped.has(version)) grouped.set(version, []);
        grouped.get(version)!.push(run);
      });

    return Array.from(grouped.entries())
      .map(([promptVersion, promptRuns]) => {
        const cards = promptRuns
          .map((run) => scorecards.find((sc) => sc.evaluationRunId === run.runId))
          .filter(Boolean) as QualityScorecard[];
        const passedCases = promptRuns.reduce((sum, r) => sum + r.passedCases, 0);
        const totalCases = promptRuns.reduce((sum, r) => sum + r.totalCases, 0);
        return {
          promptVersion,
          evaluations: promptRuns.length,
          averageAccuracy: average(cards.map((c) => c.accuracy)),
          averageFaithfulness: average(cards.map((c) => c.faithfulness)),
          averageLatency: average(promptRuns.map((r) => r.durationMs)),
          averageCost: average(cards.map((c) => c.costScore)),
          passRate: totalCases === 0 ? 0 : (passedCases / totalCases) * 100,
          overallScore: average(cards.map((c) => c.overallScore)),
        };
      })
      .sort((a, b) => b.overallScore - a.overallScore);
  }, [runs, scorecards]);

  const winner = summaries[0];

  return (
    <Stack spacing={3}>
      <Box display="flex" justifyContent="space-between" alignItems="center" flexWrap="wrap" gap={1.5}>
        <Box>
          <Typography variant="h6">Prompt Comparison</Typography>
          <Typography variant="body2" color="text.secondary">
            Prompt versions evaluated so far, compared on objective metrics rather than judgement calls.
          </Typography>
        </Box>
        <Chip icon={<CompareArrows />} label="Prompt Evaluation" color="primary" />
      </Box>

      <Grid container spacing={2}>
        <Grid size={{ xs: 12, md: 3 }}>
          <Paper sx={{ p: 2.5 }}>
            <Typography variant="h4" sx={{ fontWeight: 750 }}>
              {summaries.length}
            </Typography>
            <Typography variant="body2" color="text.secondary">
              Prompt versions
            </Typography>
          </Paper>
        </Grid>
        <Grid size={{ xs: 12, md: 3 }}>
          <Paper sx={{ p: 2.5 }}>
            <Typography variant="h4" sx={{ fontWeight: 750 }}>
              {runs.length}
            </Typography>
            <Typography variant="body2" color="text.secondary">
              Evaluation runs
            </Typography>
          </Paper>
        </Grid>
        <Grid size={{ xs: 12, md: 3 }}>
          <Paper sx={{ p: 2.5 }}>
            <Typography variant="h4" sx={{ fontWeight: 750 }}>
              {(winner?.overallScore ?? 0).toFixed(1)}
            </Typography>
            <Typography variant="body2" color="text.secondary">
              Best score
            </Typography>
          </Paper>
        </Grid>
        <Grid size={{ xs: 12, md: 3 }}>
          <Paper sx={{ p: 2.5 }}>
            <Typography variant="h4" sx={{ fontWeight: 750 }}>
              {(winner?.passRate ?? 0).toFixed(0)}%
            </Typography>
            <Typography variant="body2" color="text.secondary">
              Best pass rate
            </Typography>
          </Paper>
        </Grid>
      </Grid>

      <Card>
        <CardContent>
          <Typography variant="h6" sx={{ mb: 1.5 }}>
            Prompt Benchmark Comparison
          </Typography>
          <Divider sx={{ mb: 1.5 }} />
          {summaries.length === 0 ? (
            <EmptyState
              title="No prompt-tagged evaluations yet"
              description="Run an evaluation with a prompt template/version selected in the Runner above to see comparisons here."
            />
          ) : (
            <Table size="small">
              <TableHead>
                <TableRow>
                  <TableCell>Prompt version</TableCell>
                  <TableCell>Runs</TableCell>
                  <TableCell>Accuracy</TableCell>
                  <TableCell>Faithfulness</TableCell>
                  <TableCell>Pass %</TableCell>
                  <TableCell>Latency</TableCell>
                  <TableCell>Cost</TableCell>
                  <TableCell>Overall</TableCell>
                </TableRow>
              </TableHead>
              <TableBody>
                {summaries.map((summary) => (
                  <TableRow key={summary.promptVersion} hover>
                    <TableCell sx={{ fontFamily: MONO_STACK, fontSize: '0.75rem' }}>
                      {summary.promptVersion}
                    </TableCell>
                    <TableCell>{summary.evaluations}</TableCell>
                    <TableCell>{summary.averageAccuracy.toFixed(1)}</TableCell>
                    <TableCell>{summary.averageFaithfulness.toFixed(1)}</TableCell>
                    <TableCell>{summary.passRate.toFixed(1)}%</TableCell>
                    <TableCell>{summary.averageLatency.toFixed(0)} ms</TableCell>
                    <TableCell>{summary.averageCost.toFixed(1)}</TableCell>
                    <TableCell>
                      <Chip
                        size="small"
                        label={summary.overallScore.toFixed(1)}
                        color={scoreTone(summary.overallScore)}
                      />
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>

      {winner && (
        <Card>
          <CardContent>
            <Typography variant="h6" sx={{ mb: 1.5 }}>
              Recommended Prompt Version
            </Typography>
            <Divider sx={{ mb: 2 }} />
            <Stack spacing={2}>
              <Typography variant="h6" sx={{ fontFamily: MONO_STACK }}>
                {winner.promptVersion}
              </Typography>
              <Stack direction="row" spacing={1.5} flexWrap="wrap" useFlexGap>
                <Chip icon={<AutoFixHigh />} label={`Overall ${winner.overallScore.toFixed(1)}`} color="success" />
                <Chip icon={<Psychology />} label={`Accuracy ${winner.averageAccuracy.toFixed(1)}`} />
                <Chip icon={<CheckCircle />} label={`Pass ${winner.passRate.toFixed(1)}%`} />
                <Chip icon={<Speed />} label={`${winner.averageLatency.toFixed(0)} ms`} />
                <Chip icon={<AttachMoney />} label={`Cost ${winner.averageCost.toFixed(1)}`} />
                <Chip icon={<TrendingUp />} label={`${winner.evaluations} evaluations`} />
              </Stack>
            </Stack>
          </CardContent>
        </Card>
      )}
    </Stack>
  );
}
