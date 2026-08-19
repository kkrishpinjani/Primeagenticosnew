'use client';

import * as React from 'react';
import {
  AttachMoney,
  CompareArrows,
  EmojiEvents,
  Psychology,
  Security,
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
import { scoreTone } from '@/components/evaluation/evaluationMeta';
import type { AIModel } from '@/types/llmops';
import type { EvaluationRun, QualityScorecard } from '@/types/evaluation';

interface ModelComparisonProps {
  runs: EvaluationRun[];
  scorecards: QualityScorecard[];
  models: AIModel[];
}

interface ModelSummary {
  modelId: string;
  modelName: string;
  evaluations: number;
  averageAccuracy: number;
  averageFaithfulness: number;
  averageLatency: number;
  averageCost: number;
  overallScore: number;
}

function average(values: number[]): number {
  return values.length === 0 ? 0 : values.reduce((sum, v) => sum + v, 0) / values.length;
}

export default function ModelComparison({ runs, scorecards, models }: ModelComparisonProps) {
  const modelNames = React.useMemo(
    () => new Map(models.map((m) => [m.modelId, m.name])),
    [models],
  );

  const summaries = React.useMemo<ModelSummary[]>(() => {
    const grouped = new Map<string, EvaluationRun[]>();
    runs
      .filter((r) => r.status === 'Completed')
      .forEach((run) => {
        if (!grouped.has(run.model)) grouped.set(run.model, []);
        grouped.get(run.model)!.push(run);
      });

    return Array.from(grouped.entries())
      .map(([modelId, modelRuns]) => {
        const cards = modelRuns
          .map((run) => scorecards.find((sc) => sc.evaluationRunId === run.runId))
          .filter(Boolean) as QualityScorecard[];
        return {
          modelId,
          modelName: modelNames.get(modelId) ?? modelId,
          evaluations: modelRuns.length,
          averageAccuracy: average(cards.map((c) => c.accuracy)),
          averageFaithfulness: average(cards.map((c) => c.faithfulness)),
          averageLatency: average(modelRuns.map((r) => r.durationMs)),
          averageCost: average(cards.map((c) => c.costScore)),
          overallScore: average(cards.map((c) => c.overallScore)),
        };
      })
      .sort((a, b) => b.overallScore - a.overallScore);
  }, [runs, scorecards, modelNames]);

  const winner = summaries[0];

  return (
    <Stack spacing={3}>
      <Box display="flex" justifyContent="space-between" alignItems="center" flexWrap="wrap" gap={1.5}>
        <Box>
          <Typography variant="h6">Model Comparison</Typography>
          <Typography variant="body2" color="text.secondary">
            Every model evaluated so far, ranked by overall quality.
          </Typography>
        </Box>
        <Chip icon={<CompareArrows />} label="Side-by-Side Evaluation" color="primary" />
      </Box>

      <Grid container spacing={2}>
        <Grid size={{ xs: 12, md: 3 }}>
          <Paper sx={{ p: 2.5 }}>
            <Typography variant="h4" sx={{ fontWeight: 750 }}>
              {summaries.length}
            </Typography>
            <Typography variant="body2" color="text.secondary">
              Compared models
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
              {scorecards.length}
            </Typography>
            <Typography variant="body2" color="text.secondary">
              Scorecards
            </Typography>
          </Paper>
        </Grid>
        <Grid size={{ xs: 12, md: 3 }}>
          <Paper sx={{ p: 2.5 }}>
            <Typography variant="h4" sx={{ fontWeight: 750 }}>
              {(winner?.overallScore ?? 0).toFixed(1)}
            </Typography>
            <Typography variant="body2" color="text.secondary">
              Best overall score
            </Typography>
          </Paper>
        </Grid>
      </Grid>

      <Card>
        <CardContent>
          <Typography variant="h6" sx={{ mb: 1.5 }}>
            Model Benchmark Comparison
          </Typography>
          <Divider sx={{ mb: 1.5 }} />
          {summaries.length === 0 ? (
            <EmptyState
              title="No completed evaluations yet"
              description="Run an evaluation in the Runner above — models appear here once at least one run completes."
            />
          ) : (
            <Table size="small">
              <TableHead>
                <TableRow>
                  <TableCell>Model</TableCell>
                  <TableCell>Evaluations</TableCell>
                  <TableCell>Accuracy</TableCell>
                  <TableCell>Faithfulness</TableCell>
                  <TableCell>Avg latency</TableCell>
                  <TableCell>Cost score</TableCell>
                  <TableCell>Overall</TableCell>
                </TableRow>
              </TableHead>
              <TableBody>
                {summaries.map((summary) => (
                  <TableRow key={summary.modelId} hover>
                    <TableCell>
                      <Typography fontWeight={700}>{summary.modelName}</Typography>
                    </TableCell>
                    <TableCell>{summary.evaluations}</TableCell>
                    <TableCell>{summary.averageAccuracy.toFixed(1)}</TableCell>
                    <TableCell>{summary.averageFaithfulness.toFixed(1)}</TableCell>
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
              Recommended Model
            </Typography>
            <Divider sx={{ mb: 2 }} />
            <Stack spacing={2}>
              <Typography variant="h5">{winner.modelName}</Typography>
              <Stack direction="row" spacing={1.5} flexWrap="wrap" useFlexGap>
                <Chip icon={<EmojiEvents />} label={`Overall ${winner.overallScore.toFixed(1)}`} color="success" />
                <Chip icon={<Psychology />} label={`Accuracy ${winner.averageAccuracy.toFixed(1)}`} />
                <Chip icon={<Security />} label={`Faithfulness ${winner.averageFaithfulness.toFixed(1)}`} />
                <Chip icon={<Speed />} label={`${winner.averageLatency.toFixed(0)} ms`} />
                <Chip icon={<AttachMoney />} label={`Cost ${winner.averageCost.toFixed(1)}`} />
                <Chip icon={<TrendingUp />} label={`${winner.evaluations} runs`} />
              </Stack>
            </Stack>
          </CardContent>
        </Card>
      )}
    </Stack>
  );
}
