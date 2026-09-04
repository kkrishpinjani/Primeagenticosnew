'use client';

/**
 * DSPy pillar — Optimization tab (Sprint 23).
 *
 * Runs a real DSPy teleprompter compile (BootstrapFewShot,
 * BootstrapFewShotWithRandomSearch, MIPROv2 or COPRO — UI →
 * `/dspy/programs/:id/optimize` → `dspy_engine.py` → sidecar). Baseline and
 * optimized scores are both measured by the same real `Evaluate` call the
 * runner performs before/after compiling; the "log" lines rendered here are
 * the runner's own real progress narration, not a simulated progress bar.
 * Every completed run becomes one bar in the version-comparison chart below,
 * since a successful compile bumps `program.version` for real.
 */

import * as React from 'react';
import { Alert, Box, Button, Card, Chip, CircularProgress, Divider, MenuItem, Slider, Stack, TextField, Typography } from '@mui/material';
import ArrowUpwardIcon from '@mui/icons-material/ArrowUpward';
import TuneIcon from '@mui/icons-material/Tune';
import PlayArrowIcon from '@mui/icons-material/PlayArrow';
import { motion } from 'framer-motion';
import { Bar, BarChart, CartesianGrid, Legend, ResponsiveContainer, Tooltip as RTooltip, XAxis, YAxis } from 'recharts';
import { useSnackbar } from 'notistack';

import { EmptyState } from '@/components/common/StateViews';
import type { UseDspyResult } from '@/hooks/useDspy';
import type { DspyMetricName, DspyOptimizerName } from '@/types/dspy';

const OPTIMIZERS: { value: DspyOptimizerName; label: string; hint: string }[] = [
  { value: 'BootstrapFewShot', label: 'BootstrapFewShot', hint: 'Fast — bootstraps a few worked examples as demos' },
  { value: 'BootstrapFewShotWithRandomSearch', label: 'Bootstrap + Random Search', hint: 'Tries several demo sets, keeps the best' },
  { value: 'MIPROv2', label: 'MIPROv2', hint: 'Proposes and searches better instructions + demos (slower)' },
  { value: 'COPRO', label: 'COPRO', hint: 'Coordinate-ascent instruction search (slower)' },
];
const METRICS: DspyMetricName[] = ['exact_match', 'contains', 'f1'];

export default function DspyOptimization({ dspy }: { dspy: UseDspyResult }) {
  const { enqueueSnackbar } = useSnackbar();
  const { selectedProgram, datasets, optimizing, lastOptimization, optimizeProgram, optimizationRuns, refreshOptimizations } = dspy;

  const [datasetId, setDatasetId] = React.useState('');
  const [optimizer, setOptimizer] = React.useState<DspyOptimizerName>('BootstrapFewShot');
  const [metric, setMetric] = React.useState<DspyMetricName>('exact_match');
  const [maxDemos, setMaxDemos] = React.useState(4);

  React.useEffect(() => {
    if (!datasetId && datasets.length) setDatasetId(datasets[0].datasetId);
  }, [datasets, datasetId]);

  React.useEffect(() => {
    if (selectedProgram) void refreshOptimizations(selectedProgram.programId);
  }, [selectedProgram?.programId, refreshOptimizations]);

  if (!selectedProgram) {
    return <EmptyState icon={TuneIcon} title="No program selected" description="Choose a program to compile it with a real DSPy optimizer." dense />;
  }

  const run = async () => {
    if (!datasetId) {
      enqueueSnackbar('Create a dataset first', { variant: 'warning' });
      return;
    }
    try {
      await optimizeProgram(selectedProgram.programId, datasetId, optimizer, metric, maxDemos);
      enqueueSnackbar('Optimization complete', { variant: 'success' });
    } catch (err) {
      enqueueSnackbar(err instanceof Error ? err.message : 'Optimization failed', { variant: 'error' });
    }
  };

  const chartData = [...optimizationRuns]
    .filter((r) => r.status === 'Completed')
    .reverse()
    .map((r, i) => ({ name: `v${i + 1}·${r.optimizer}`, baseline: r.baselineScore ?? 0, optimized: r.optimizedScore ?? 0 }));

  return (
    <Stack spacing={2.5}>
      <Card variant="outlined" sx={{ p: 2.5 }}>
        <Stack spacing={2}>
          <Stack direction={{ xs: 'column', md: 'row' }} spacing={2}>
            <TextField select label="Optimizer" value={optimizer} onChange={(e) => setOptimizer(e.target.value as DspyOptimizerName)} sx={{ minWidth: 260 }}>
              {OPTIMIZERS.map((o) => (
                <MenuItem key={o.value} value={o.value}>
                  <Stack>
                    <Typography variant="body2">{o.label}</Typography>
                    <Typography variant="caption" color="text.secondary">
                      {o.hint}
                    </Typography>
                  </Stack>
                </MenuItem>
              ))}
            </TextField>
            <TextField select label="Dataset" value={datasetId} onChange={(e) => setDatasetId(e.target.value)} sx={{ minWidth: 200 }} disabled={!datasets.length}>
              {datasets.map((d) => (
                <MenuItem key={d.datasetId} value={d.datasetId}>
                  {d.name} ({d.exampleCount})
                </MenuItem>
              ))}
            </TextField>
            <TextField select label="Metric" value={metric} onChange={(e) => setMetric(e.target.value as DspyMetricName)} sx={{ minWidth: 140 }}>
              {METRICS.map((m) => (
                <MenuItem key={m} value={m}>
                  {m}
                </MenuItem>
              ))}
            </TextField>
          </Stack>
          <Box sx={{ px: 1, maxWidth: 320 }}>
            <Typography variant="caption" color="text.secondary">
              Max demos: {maxDemos}
            </Typography>
            <Slider size="small" min={1} max={8} step={1} value={maxDemos} onChange={(_, v) => setMaxDemos(v as number)} marks />
          </Box>
          <Stack direction="row" spacing={1.5} alignItems="center">
            <Button variant="contained" startIcon={optimizing ? <CircularProgress size={16} color="inherit" /> : <PlayArrowIcon />} onClick={run} disabled={optimizing || !datasets.length}>
              {optimizing ? 'Compiling…' : 'Run Optimization'}
            </Button>
            {optimizing && (
              <Typography variant="caption" color="text.secondary">
                Real optimizers make several LM calls per candidate — this can take a few minutes on a local model.
              </Typography>
            )}
          </Stack>
        </Stack>
      </Card>

      {!datasets.length && <Alert severity="info">Create a dataset in the Datasets tab first.</Alert>}

      {optimizing && (
        <Card component={motion.div} initial={{ opacity: 0 }} animate={{ opacity: 1 }} variant="outlined" sx={{ p: 3 }}>
          <Stack direction="row" spacing={2} alignItems="center">
            <Box sx={{ position: 'relative', width: 40, height: 40, display: 'grid', placeItems: 'center' }}>
              <CircularProgress size={40} thickness={3} />
              <TuneIcon sx={{ position: 'absolute', fontSize: 16 }} color="primary" />
            </Box>
            <Box>
              <Typography variant="body2" sx={{ fontWeight: 600 }}>
                Compiling {selectedProgram.name} with {optimizer}
              </Typography>
              <Typography variant="caption" color="text.secondary">
                Baseline evaluation → candidate search → re-evaluation
              </Typography>
            </Box>
          </Stack>
        </Card>
      )}

      {lastOptimization && !optimizing && (
        <Card component={motion.div} initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} variant="outlined" sx={{ p: 2.5 }}>
          <Stack spacing={1.5}>
            <Stack direction="row" spacing={1} alignItems="center">
              <Typography variant="subtitle1" sx={{ fontWeight: 700 }}>
                {lastOptimization.optimizer} on {lastOptimization.datasetName}
              </Typography>
              <Chip size="small" color={lastOptimization.status === 'Completed' ? 'success' : 'error'} label={lastOptimization.status} />
            </Stack>

            {lastOptimization.error && <Alert severity="error">{lastOptimization.error}</Alert>}

            {lastOptimization.status === 'Completed' && (
              <Stack direction="row" spacing={4} alignItems="center">
                <Box>
                  <Typography variant="caption" color="text.secondary">
                    Baseline
                  </Typography>
                  <Typography variant="h5" sx={{ fontWeight: 750 }}>
                    {lastOptimization.baselineScore?.toFixed(1) ?? '—'}
                  </Typography>
                </Box>
                <ArrowUpwardIcon color={(lastOptimization.optimizedScore ?? 0) >= (lastOptimization.baselineScore ?? 0) ? 'success' : 'error'} sx={{ transform: (lastOptimization.optimizedScore ?? 0) >= (lastOptimization.baselineScore ?? 0) ? 'none' : 'rotate(180deg)' }} />
                <Box>
                  <Typography variant="caption" color="text.secondary">
                    Optimized
                  </Typography>
                  <Typography variant="h5" sx={{ fontWeight: 750, color: 'success.main' }}>
                    {lastOptimization.optimizedScore?.toFixed(1) ?? '—'}
                  </Typography>
                </Box>
                <Box>
                  <Typography variant="caption" color="text.secondary">
                    Demos
                  </Typography>
                  <Typography variant="h5" sx={{ fontWeight: 750 }}>
                    {lastOptimization.demosCount ?? 0}
                  </Typography>
                </Box>
                <Box>
                  <Typography variant="caption" color="text.secondary">
                    Duration
                  </Typography>
                  <Typography variant="h5" sx={{ fontWeight: 750 }}>
                    {lastOptimization.durationMs ? `${(lastOptimization.durationMs / 1000).toFixed(1)}s` : '—'}
                  </Typography>
                </Box>
              </Stack>
            )}

            {lastOptimization.log && (
              <>
                <Divider />
                <Box component="pre" sx={{ fontSize: 12, fontFamily: 'monospace', whiteSpace: 'pre-wrap', m: 0, color: 'text.secondary' }}>
                  {lastOptimization.log}
                </Box>
              </>
            )}
          </Stack>
        </Card>
      )}

      {chartData.length > 0 && (
        <Card variant="outlined" sx={{ p: 2 }}>
          <Typography variant="subtitle2" sx={{ fontWeight: 700, mb: 1 }}>
            Version comparison — baseline vs. optimized
          </Typography>
          <Box sx={{ height: 220 }}>
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={chartData}>
                <CartesianGrid strokeDasharray="3 3" opacity={0.2} />
                <XAxis dataKey="name" fontSize={11} />
                <YAxis domain={[0, 100]} fontSize={11} />
                <RTooltip />
                <Legend />
                <Bar dataKey="baseline" fill="#94a3b8" radius={[4, 4, 0, 0]} name="Baseline" />
                <Bar dataKey="optimized" fill="var(--mui-palette-success-main, #22c55e)" radius={[4, 4, 0, 0]} name="Optimized" />
              </BarChart>
            </ResponsiveContainer>
          </Box>
        </Card>
      )}

      {!lastOptimization && !optimizing && optimizationRuns.length === 0 && (
        <EmptyState icon={TuneIcon} title="No optimization runs yet" description="Compile this program with a real DSPy optimizer to bootstrap few-shot demos or search better instructions." dense />
      )}
    </Stack>
  );
}
