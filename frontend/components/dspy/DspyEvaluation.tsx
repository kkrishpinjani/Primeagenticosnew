'use client';

/**
 * DSPy pillar — Evaluation tab (Sprint 23).
 *
 * Runs a real `dspy.evaluate.Evaluate` sweep (UI → `/dspy/programs/:id/
 * evaluate` → `dspy_engine.py` → sidecar) over a chosen dataset/metric and
 * renders the genuine per-example results the runner returned — scores are
 * never estimated or interpolated between runs.
 */

import * as React from 'react';
import { Alert, Box, Button, Card, Chip, CircularProgress, MenuItem, Stack, Table, TableBody, TableCell, TableContainer, TableHead, TableRow, TextField, Typography } from '@mui/material';
import CheckCircleIcon from '@mui/icons-material/CheckCircle';
import CancelIcon from '@mui/icons-material/Cancel';
import EmojiEventsIcon from '@mui/icons-material/EmojiEvents';
import PlayArrowIcon from '@mui/icons-material/PlayArrow';
import { motion } from 'framer-motion';
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip as RTooltip, XAxis, YAxis } from 'recharts';
import { useSnackbar } from 'notistack';

import { EmptyState } from '@/components/common/StateViews';
import type { UseDspyResult } from '@/hooks/useDspy';
import type { DspyMetricName } from '@/types/dspy';

const METRICS: DspyMetricName[] = ['exact_match', 'contains', 'f1'];

function ScoreRing({ score }: { score: number | null }) {
  const value = score ?? 0;
  const color = value >= 80 ? 'success.main' : value >= 50 ? 'warning.main' : 'error.main';
  return (
    <Box sx={{ position: 'relative', display: 'inline-flex' }}>
      <CircularProgress variant="determinate" value={value} size={92} thickness={4} sx={{ color }} />
      <Box sx={{ position: 'absolute', inset: 0, display: 'grid', placeItems: 'center' }}>
        <Typography variant="h6" sx={{ fontWeight: 750 }}>
          {score != null ? `${value.toFixed(0)}` : '—'}
        </Typography>
      </Box>
    </Box>
  );
}

export default function DspyEvaluation({ dspy }: { dspy: UseDspyResult }) {
  const { enqueueSnackbar } = useSnackbar();
  const { selectedProgram, datasets, evaluating, lastEvaluation, evaluateProgram, evaluationRuns, refreshEvaluations } = dspy;

  const [datasetId, setDatasetId] = React.useState('');
  const [metric, setMetric] = React.useState<DspyMetricName>('exact_match');

  React.useEffect(() => {
    if (!datasetId && datasets.length) setDatasetId(datasets[0].datasetId);
  }, [datasets, datasetId]);

  React.useEffect(() => {
    if (selectedProgram) void refreshEvaluations(selectedProgram.programId);
  }, [selectedProgram?.programId, refreshEvaluations]);

  if (!selectedProgram) {
    return <EmptyState icon={EmojiEventsIcon} title="No program selected" description="Choose a program to evaluate it against a real dataset." dense />;
  }

  const run = async () => {
    if (!datasetId) {
      enqueueSnackbar('Create a dataset first', { variant: 'warning' });
      return;
    }
    try {
      await evaluateProgram(selectedProgram.programId, datasetId, metric);
    } catch (err) {
      enqueueSnackbar(err instanceof Error ? err.message : 'Evaluation failed', { variant: 'error' });
    }
  };

  const history = [...evaluationRuns]
    .filter((r) => r.status === 'Completed')
    .reverse()
    .map((r, i) => ({ name: `#${i + 1}`, score: r.score ?? 0, metric: r.metric }));

  return (
    <Stack spacing={2.5}>
      <Stack direction={{ xs: 'column', sm: 'row' }} spacing={2} alignItems={{ sm: 'flex-end' }}>
        <TextField select label="Dataset" value={datasetId} onChange={(e) => setDatasetId(e.target.value)} sx={{ minWidth: 220 }} disabled={!datasets.length}>
          {datasets.map((d) => (
            <MenuItem key={d.datasetId} value={d.datasetId}>
              {d.name} ({d.exampleCount})
            </MenuItem>
          ))}
        </TextField>
        <TextField select label="Metric" value={metric} onChange={(e) => setMetric(e.target.value as DspyMetricName)} sx={{ minWidth: 160 }}>
          {METRICS.map((m) => (
            <MenuItem key={m} value={m}>
              {m}
            </MenuItem>
          ))}
        </TextField>
        <Button variant="contained" startIcon={evaluating ? <CircularProgress size={16} color="inherit" /> : <PlayArrowIcon />} onClick={run} disabled={evaluating || !datasets.length}>
          {evaluating ? 'Evaluating…' : 'Run Evaluation'}
        </Button>
      </Stack>

      {!datasets.length && <Alert severity="info">Create a dataset in the Datasets tab first.</Alert>}

      {lastEvaluation && (
        <Card component={motion.div} initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} variant="outlined" sx={{ p: 2.5 }}>
          <Stack direction={{ xs: 'column', sm: 'row' }} spacing={3} alignItems="center">
            <ScoreRing score={lastEvaluation.score} />
            <Stack spacing={0.5} sx={{ flex: 1 }}>
              <Stack direction="row" spacing={1} alignItems="center">
                <Typography variant="subtitle1" sx={{ fontWeight: 700 }}>
                  {lastEvaluation.datasetName} · {lastEvaluation.metric}
                </Typography>
                <Chip size="small" color={lastEvaluation.status === 'Completed' ? 'success' : 'error'} label={lastEvaluation.status} />
              </Stack>
              <Typography variant="body2" color="text.secondary">
                {lastEvaluation.correctExamples} / {lastEvaluation.totalExamples} correct · {lastEvaluation.durationMs} ms
              </Typography>
              {lastEvaluation.error && <Alert severity="error" sx={{ mt: 1 }}>{lastEvaluation.error}</Alert>}
            </Stack>
          </Stack>

          {lastEvaluation.details.length > 0 && (
            <TableContainer sx={{ mt: 2, maxHeight: 320 }}>
              <Table size="small" stickyHeader>
                <TableHead>
                  <TableRow>
                    <TableCell>Inputs</TableCell>
                    <TableCell>Expected</TableCell>
                    <TableCell>Predicted</TableCell>
                    <TableCell align="center">Result</TableCell>
                  </TableRow>
                </TableHead>
                <TableBody>
                  {lastEvaluation.details.map((row, i) => (
                    <TableRow key={i} hover>
                      <TableCell sx={{ maxWidth: 220, fontSize: 12 }}>{JSON.stringify(row.inputs)}</TableCell>
                      <TableCell sx={{ maxWidth: 180, fontSize: 12 }}>{JSON.stringify(row.expected)}</TableCell>
                      <TableCell sx={{ maxWidth: 180, fontSize: 12 }}>{JSON.stringify(row.predicted)}</TableCell>
                      <TableCell align="center">
                        {row.correct ? <CheckCircleIcon color="success" fontSize="small" /> : <CancelIcon color="error" fontSize="small" />}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </TableContainer>
          )}
        </Card>
      )}

      {history.length > 1 && (
        <Card variant="outlined" sx={{ p: 2 }}>
          <Typography variant="subtitle2" sx={{ fontWeight: 700, mb: 1 }}>
            Score history
          </Typography>
          <Box sx={{ height: 180 }}>
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={history}>
                <CartesianGrid strokeDasharray="3 3" opacity={0.2} />
                <XAxis dataKey="name" fontSize={11} />
                <YAxis domain={[0, 100]} fontSize={11} />
                <RTooltip />
                <Bar dataKey="score" fill="var(--mui-palette-primary-main, #6366f1)" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </Box>
        </Card>
      )}

      {!lastEvaluation && !evaluating && evaluationRuns.length === 0 && (
        <EmptyState icon={EmojiEventsIcon} title="No evaluation runs yet" description="Run an evaluation to score this program against a real dataset." dense />
      )}
    </Stack>
  );
}
