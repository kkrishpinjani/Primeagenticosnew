'use client';

import * as React from 'react';
import { Assessment, AttachMoney, CheckCircle, Cancel as CancelIcon, PlayArrow, Speed, Timer, Visibility } from '@mui/icons-material';
import {
  Alert,
  Box,
  Button,
  Card,
  CardContent,
  Chip,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  Divider,
  FormControl,
  Grid,
  InputLabel,
  LinearProgress,
  MenuItem,
  Paper,
  Select,
  Stack,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableRow,
  TextField,
  Typography,
} from '@mui/material';

import { EmptyState } from '@/components/common/StateViews';
import type { AIModel, BenchmarkResult, Dataset, EvaluationRun } from '@/types/llmops';

interface ModelEvaluationProps {
  models: AIModel[];
  datasets: Dataset[];
  evaluations: EvaluationRun[];
  benchmarks: BenchmarkResult[];
  onRunEvaluation: (evaluation: Partial<EvaluationRun>) => Promise<void>;
}

function scoreColor(score: number) {
  if (score >= 90) return 'success' as const;
  if (score >= 75) return 'warning' as const;
  return 'error' as const;
}

export default function ModelEvaluation({
  models,
  datasets,
  evaluations,
  benchmarks,
  onRunEvaluation,
}: ModelEvaluationProps) {
  const [dialogOpen, setDialogOpen] = React.useState(false);
  const [form, setForm] = React.useState<Partial<EvaluationRun>>({ benchmark: 'Enterprise' });
  const [busy, setBusy] = React.useState(false);
  const [formError, setFormError] = React.useState<string | null>(null);
  const [viewing, setViewing] = React.useState<EvaluationRun | null>(null);

  const averageAccuracy = evaluations.length === 0 ? 0 : evaluations.reduce((sum, e) => sum + e.accuracy, 0) / evaluations.length;
  const averageLatency = evaluations.length === 0 ? 0 : evaluations.reduce((sum, e) => sum + e.latencyMs, 0) / evaluations.length;
  const averageCost = evaluations.length === 0 ? 0 : evaluations.reduce((sum, e) => sum + e.costPer1KTokens, 0) / evaluations.length;

  const datasetName = React.useCallback(
    (id: string) => datasets.find((d) => d.datasetId === id)?.name ?? id,
    [datasets],
  );

  async function run() {
    setBusy(true);
    setFormError(null);
    try {
      await onRunEvaluation(form);
      setDialogOpen(false);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Evaluation failed.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <Stack spacing={3}>
      <Grid container spacing={2}>
        <Grid size={{ xs: 12, md: 3 }}>
          <Card>
            <CardContent>
              <Stack spacing={1}>
                <Assessment color="primary" />
                <Typography variant="body2" color="text.secondary">
                  Evaluations
                </Typography>
                <Typography variant="h4">{evaluations.length}</Typography>
              </Stack>
            </CardContent>
          </Card>
        </Grid>
        <Grid size={{ xs: 12, md: 3 }}>
          <Card>
            <CardContent>
              <Stack spacing={1}>
                <Speed color="success" />
                <Typography variant="body2" color="text.secondary">
                  Avg Accuracy
                </Typography>
                <Typography variant="h4">{averageAccuracy.toFixed(1)}%</Typography>
              </Stack>
            </CardContent>
          </Card>
        </Grid>
        <Grid size={{ xs: 12, md: 3 }}>
          <Card>
            <CardContent>
              <Stack spacing={1}>
                <Timer color="warning" />
                <Typography variant="body2" color="text.secondary">
                  Avg Latency
                </Typography>
                <Typography variant="h4">{averageLatency.toFixed(0)} ms</Typography>
              </Stack>
            </CardContent>
          </Card>
        </Grid>
        <Grid size={{ xs: 12, md: 3 }}>
          <Card>
            <CardContent>
              <Stack spacing={1}>
                <AttachMoney color="secondary" />
                <Typography variant="body2" color="text.secondary">
                  Avg Cost / 1K
                </Typography>
                <Typography variant="h4">${averageCost.toFixed(3)}</Typography>
              </Stack>
            </CardContent>
          </Card>
        </Grid>
      </Grid>

      <Card>
        <CardContent>
          <Stack spacing={2}>
            <Box display="flex" justifyContent="space-between" alignItems="center">
              <Typography variant="h6">Evaluation Runs</Typography>
              <Button
                variant="contained"
                startIcon={<PlayArrow />}
                disabled={models.length === 0}
                onClick={() => {
                  setFormError(null);
                  setForm({ modelId: models[0]?.modelId ?? '', datasetId: datasets[0]?.datasetId, benchmark: 'Enterprise' });
                  setDialogOpen(true);
                }}
              >
                Run Evaluation
              </Button>
            </Box>
            <Divider />

            {evaluations.length === 0 ? (
              <EmptyState title="No evaluations yet" description="Run a benchmark against a registered model to measure accuracy, latency and cost." />
            ) : (
              <Table>
                <TableHead>
                  <TableRow>
                    <TableCell>Model</TableCell>
                    <TableCell>Dataset</TableCell>
                    <TableCell>Benchmark</TableCell>
                    <TableCell>Accuracy</TableCell>
                    <TableCell>Latency</TableCell>
                    <TableCell>Cost / 1K</TableCell>
                    <TableCell>Completed</TableCell>
                    <TableCell align="right">Actions</TableCell>
                  </TableRow>
                </TableHead>
                <TableBody>
                  {evaluations.map((item) => (
                    <TableRow hover key={item.evaluationId}>
                      <TableCell>{item.modelName || item.modelId}</TableCell>
                      <TableCell>{item.datasetId ? datasetName(item.datasetId) : '-'}</TableCell>
                      <TableCell>{item.benchmark}</TableCell>
                      <TableCell>
                        <Stack spacing={0.5}>
                          <LinearProgress variant="determinate" value={item.accuracy} />
                          <Typography variant="caption">
                            {item.accuracy}%
                            {item.recordsEvaluated ? ` (${item.recordsCorrect ?? 0}/${item.recordsEvaluated})` : ''}
                          </Typography>
                        </Stack>
                      </TableCell>
                      <TableCell>{item.latencyMs} ms</TableCell>
                      <TableCell>${item.costPer1KTokens}</TableCell>
                      <TableCell>{new Date(item.completedAt).toLocaleString()}</TableCell>
                      <TableCell align="right">
                        <Button
                          size="small"
                          startIcon={<Visibility />}
                          disabled={!item.results || item.results.length === 0}
                          onClick={() => setViewing(item)}
                        >
                          View answers
                        </Button>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            )}
          </Stack>
        </CardContent>
      </Card>

      <Card>
        <CardContent>
          <Stack spacing={2}>
            <Typography variant="h6">Benchmark Leaderboard</Typography>
            <Divider />
            {benchmarks.length === 0 ? (
              <EmptyState title="No benchmark results yet" description="Results appear here once an evaluation has been run." dense />
            ) : (
              <Grid container spacing={2}>
                {benchmarks.map((result) => (
                  <Grid key={result.benchmarkId} size={{ xs: 12, md: 6, lg: 4 }}>
                    <Paper sx={{ p: 3 }}>
                      <Stack spacing={1.5}>
                        <Typography fontWeight={700}>{result.benchmark}</Typography>
                        <Typography variant="body2" color="text.secondary">
                          {result.modelName}
                        </Typography>
                        <Chip color={scoreColor(result.score)} label={`Score ${result.score}`} />
                        <Typography variant="body2">Rank #{result.ranking}</Typography>
                      </Stack>
                    </Paper>
                  </Grid>
                ))}
              </Grid>
            )}
          </Stack>
        </CardContent>
      </Card>

      <Dialog open={dialogOpen} onClose={() => setDialogOpen(false)} maxWidth="sm" fullWidth>
        <DialogTitle>Run Evaluation</DialogTitle>
        <DialogContent>
          <Stack spacing={2} mt={2}>
            {formError && <Alert severity="error">{formError}</Alert>}
            <Alert severity="info" variant="outlined">
              This sends the dataset's real prompts to the model's actual local Ollama endpoint
              and grades the responses — only models synced from Ollama (marked "local") can be
              evaluated for real, and the dataset needs at least one prompt/expected-answer
              record.
            </Alert>
            <FormControl fullWidth>
              <InputLabel>Model</InputLabel>
              <Select
                value={form.modelId ?? ''}
                label="Model"
                onChange={(e) => setForm({ ...form, modelId: e.target.value })}
              >
                {models.map((model) => (
                  <MenuItem key={model.modelId} value={model.modelId}>
                    {model.name}
                    {model.owner !== 'local-ollama' ? ' (not locally reachable)' : ' (local)'}
                  </MenuItem>
                ))}
              </Select>
            </FormControl>
            <FormControl fullWidth>
              <InputLabel>Dataset</InputLabel>
              <Select
                value={form.datasetId ?? ''}
                label="Dataset"
                onChange={(e) => setForm({ ...form, datasetId: e.target.value })}
              >
                {datasets.map((dataset) => (
                  <MenuItem key={dataset.datasetId} value={dataset.datasetId}>
                    {dataset.name} ({dataset.records?.length ?? 0} record{dataset.records?.length === 1 ? '' : 's'})
                  </MenuItem>
                ))}
              </Select>
            </FormControl>
            <TextField
              label="Benchmark"
              fullWidth
              value={form.benchmark ?? ''}
              onChange={(e) => setForm({ ...form, benchmark: e.target.value })}
            />
          </Stack>
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setDialogOpen(false)}>Cancel</Button>
          <Button variant="contained" disabled={busy} onClick={() => void run()}>
            Run
          </Button>
        </DialogActions>
      </Dialog>

      <Dialog open={viewing !== null} onClose={() => setViewing(null)} maxWidth="md" fullWidth>
        <DialogTitle>
          {viewing?.modelName || viewing?.modelId} — real answers ({viewing?.recordsCorrect ?? 0}/
          {viewing?.recordsEvaluated ?? 0} correct)
        </DialogTitle>
        <DialogContent>
          <Stack spacing={2} mt={1}>
            {(viewing?.results ?? []).map((result, index) => (
              <Paper key={index} variant="outlined" sx={{ p: 2 }}>
                <Stack spacing={1}>
                  <Stack direction="row" spacing={1} alignItems="center">
                    {result.correct ? (
                      <Chip size="small" color="success" icon={<CheckCircle />} label="Correct" />
                    ) : (
                      <Chip size="small" color="error" icon={<CancelIcon />} label="Incorrect" />
                    )}
                  </Stack>
                  <Typography variant="caption" color="text.secondary">
                    Prompt
                  </Typography>
                  <Typography variant="body2">{result.prompt}</Typography>
                  <Typography variant="caption" color="text.secondary">
                    Expected
                  </Typography>
                  <Typography variant="body2">{result.expectedAnswer || '(none — just checking for a response)'}</Typography>
                  <Typography variant="caption" color="text.secondary">
                    Model's actual answer
                  </Typography>
                  <Typography variant="body2" sx={{ fontFamily: 'monospace', whiteSpace: 'pre-wrap' }}>
                    {result.actualAnswer}
                  </Typography>
                </Stack>
              </Paper>
            ))}
          </Stack>
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setViewing(null)}>Close</Button>
        </DialogActions>
      </Dialog>
    </Stack>
  );
}
