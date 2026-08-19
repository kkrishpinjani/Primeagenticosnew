'use client';

import * as React from 'react';
import {
  CheckCircle,
  ErrorOutline,
  PlayArrow,
  Stop,
  Timer,
} from '@mui/icons-material';
import {
  Alert,
  Box,
  Button,
  Card,
  CardContent,
  Chip,
  Divider,
  Grid,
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
  Tooltip,
  Typography,
} from '@mui/material';

import { EmptyState } from '@/components/common/StateViews';
import { EVAL_STATUS_TONE, formatDuration, relativeTime } from '@/components/evaluation/evaluationMeta';
import llmOpsService from '@/services/llmops';
import type { AIModel, PromptTemplate, PromptVersion } from '@/types/llmops';
import type { Benchmark, EvaluationDataset, EvaluationRun } from '@/types/evaluation';

interface EvaluationRunnerProps {
  runs: EvaluationRun[];
  datasets: EvaluationDataset[];
  benchmarks: Benchmark[];
  executing: boolean;
  onExecute(payload: {
    datasetId: string;
    model: string;
    name?: string;
    promptVersion?: string;
    benchmarkId?: string;
  }): Promise<EvaluationRun | undefined>;
  onCancel(runId: string): Promise<void>;
}

export default function EvaluationRunner({
  runs,
  datasets,
  benchmarks,
  executing,
  onExecute,
  onCancel,
}: EvaluationRunnerProps) {
  const [datasetId, setDatasetId] = React.useState('');
  const [benchmarkId, setBenchmarkId] = React.useState('');
  const [modelId, setModelId] = React.useState('');
  const [templateId, setTemplateId] = React.useState('');
  const [versionId, setVersionId] = React.useState('');
  const [runName, setRunName] = React.useState('');

  const [models, setModels] = React.useState<AIModel[]>([]);
  const [templates, setTemplates] = React.useState<PromptTemplate[]>([]);
  const [versions, setVersions] = React.useState<PromptVersion[]>([]);

  React.useEffect(() => {
    void llmOpsService.models().then(setModels).catch(() => setModels([]));
    void llmOpsService.promptTemplates().then(setTemplates).catch(() => setTemplates([]));
  }, []);

  React.useEffect(() => {
    if (!templateId) {
      setVersions([]);
      setVersionId('');
      return;
    }
    void llmOpsService
      .promptVersions(templateId)
      .then(setVersions)
      .catch(() => setVersions([]));
  }, [templateId]);

  const runnableModels = React.useMemo(
    () => models.filter((m) => m.owner === 'local-ollama'),
    [models],
  );
  const modelNames = React.useMemo(() => new Map(models.map((m) => [m.modelId, m.name])), [models]);

  async function execute() {
    if (!datasetId || !modelId) return;
    await onExecute({
      datasetId,
      model: modelId,
      name: runName || undefined,
      benchmarkId: benchmarkId || undefined,
      promptVersion: versionId || undefined,
    });
    setRunName('');
  }

  const activeRuns = runs.filter((run) => run.status === 'Running' || run.status === 'Pending');
  const completedRuns = runs.filter((run) => run.status === 'Completed');

  return (
    <Stack spacing={3}>
      <Box display="flex" justifyContent="space-between" alignItems="center" flexWrap="wrap" gap={1.5}>
        <Box>
          <Typography variant="h6">Evaluation Runner</Typography>
          <Typography variant="body2" color="text.secondary">
            Run a real evaluation against a local Ollama model, timed and graded case-by-case.
          </Typography>
        </Box>
        <Button
          variant="contained"
          startIcon={<PlayArrow />}
          disabled={executing || !datasetId || !modelId}
          onClick={() => void execute()}
        >
          {executing ? 'Running…' : 'Run Evaluation'}
        </Button>
      </Box>

      <Card>
        <CardContent>
          <Typography variant="h6" sx={{ mb: 1.5 }}>
            Evaluation Configuration
          </Typography>
          <Divider sx={{ mb: 2 }} />
          <Grid container spacing={2}>
            <Grid size={{ xs: 12, md: 6 }}>
              <TextField
                fullWidth
                label="Run name (optional)"
                placeholder="e.g. qwen2.5 regression check"
                value={runName}
                onChange={(e) => setRunName(e.target.value)}
              />
            </Grid>
            <Grid size={{ xs: 12, md: 6 }}>
              <Select fullWidth displayEmpty value={datasetId} onChange={(e) => setDatasetId(e.target.value)}>
                <MenuItem value="">
                  <em>Select dataset</em>
                </MenuItem>
                {datasets.map((ds) => (
                  <MenuItem key={ds.datasetId} value={ds.datasetId}>
                    {ds.name} ({ds.totalCases} cases)
                  </MenuItem>
                ))}
              </Select>
            </Grid>
            <Grid size={{ xs: 12, md: 4 }}>
              <Select fullWidth displayEmpty value={modelId} onChange={(e) => setModelId(e.target.value)}>
                <MenuItem value="">
                  <em>Select model</em>
                </MenuItem>
                {runnableModels.map((m) => (
                  <MenuItem key={m.modelId} value={m.modelId}>
                    {m.name}
                  </MenuItem>
                ))}
              </Select>
              {models.length > 0 && runnableModels.length === 0 && (
                <Typography variant="caption" color="text.secondary">
                  No locally-synced Ollama models available to evaluate.
                </Typography>
              )}
            </Grid>
            <Grid size={{ xs: 12, md: 4 }}>
              <Select
                fullWidth
                displayEmpty
                value={templateId}
                onChange={(e) => setTemplateId(e.target.value)}
              >
                <MenuItem value="">
                  <em>No prompt template</em>
                </MenuItem>
                {templates.map((t) => (
                  <MenuItem key={t.templateId} value={t.templateId}>
                    {t.name}
                  </MenuItem>
                ))}
              </Select>
            </Grid>
            <Grid size={{ xs: 12, md: 4 }}>
              <Select
                fullWidth
                displayEmpty
                value={versionId}
                disabled={!templateId}
                onChange={(e) => setVersionId(e.target.value)}
              >
                <MenuItem value="">
                  <em>{templateId ? 'Latest version' : 'Select a template first'}</em>
                </MenuItem>
                {versions.map((v) => (
                  <MenuItem key={v.versionId} value={v.versionId}>
                    v{v.version} {v.approved ? '· approved' : ''}
                  </MenuItem>
                ))}
              </Select>
            </Grid>
            <Grid size={{ xs: 12 }}>
              <Select fullWidth displayEmpty value={benchmarkId} onChange={(e) => setBenchmarkId(e.target.value)}>
                <MenuItem value="">
                  <em>No benchmark suite (freeform evaluation)</em>
                </MenuItem>
                {benchmarks.map((b) => (
                  <MenuItem key={b.benchmarkId} value={b.benchmarkId}>
                    {b.name} · {b.category}
                  </MenuItem>
                ))}
              </Select>
            </Grid>
          </Grid>
        </CardContent>
      </Card>

      <Grid container spacing={2}>
        <Grid size={{ xs: 12, md: 3 }}>
          <Paper sx={{ p: 2.5 }}>
            <Typography variant="h4" sx={{ fontWeight: 750 }}>
              {runs.length}
            </Typography>
            <Typography variant="body2" color="text.secondary">
              Total runs
            </Typography>
          </Paper>
        </Grid>
        <Grid size={{ xs: 12, md: 3 }}>
          <Paper sx={{ p: 2.5 }}>
            <Typography variant="h4" sx={{ fontWeight: 750 }}>
              {activeRuns.length}
            </Typography>
            <Typography variant="body2" color="text.secondary">
              Running
            </Typography>
          </Paper>
        </Grid>
        <Grid size={{ xs: 12, md: 3 }}>
          <Paper sx={{ p: 2.5 }}>
            <Typography variant="h4" sx={{ fontWeight: 750 }}>
              {completedRuns.length}
            </Typography>
            <Typography variant="body2" color="text.secondary">
              Completed
            </Typography>
          </Paper>
        </Grid>
        <Grid size={{ xs: 12, md: 3 }}>
          <Paper sx={{ p: 2.5 }}>
            <Typography variant="h4" sx={{ fontWeight: 750 }}>
              {benchmarks.length}
            </Typography>
            <Typography variant="body2" color="text.secondary">
              Benchmarks
            </Typography>
          </Paper>
        </Grid>
      </Grid>

      {executing && (
        <Paper sx={{ p: 3 }}>
          <Typography gutterBottom>Evaluation in progress — grading each case against the live model…</Typography>
          <LinearProgress />
        </Paper>
      )}

      <Card>
        <CardContent>
          <Typography variant="h6" sx={{ mb: 1.5 }}>
            Evaluation History
          </Typography>
          <Divider sx={{ mb: 1.5 }} />
          {runs.length === 0 ? (
            <EmptyState
              title="No evaluations run yet"
              description="Pick a dataset and a model above, then run your first evaluation."
            />
          ) : (
            <Table size="small">
              <TableHead>
                <TableRow>
                  <TableCell>Run</TableCell>
                  <TableCell>Model</TableCell>
                  <TableCell>Dataset</TableCell>
                  <TableCell>Status</TableCell>
                  <TableCell>Duration</TableCell>
                  <TableCell>Cases</TableCell>
                  <TableCell>Started</TableCell>
                  <TableCell align="right">Actions</TableCell>
                </TableRow>
              </TableHead>
              <TableBody>
                {runs.map((run) => {
                  const dataset = datasets.find((d) => d.datasetId === run.datasetId);
                  return (
                    <TableRow key={run.runId} hover>
                      <TableCell>
                        <Typography variant="body2" fontWeight={650} noWrap sx={{ maxWidth: 220 }}>
                          {run.name}
                        </Typography>
                      </TableCell>
                      <TableCell>{modelNames.get(run.model) ?? run.model}</TableCell>
                      <TableCell>{dataset?.name ?? run.datasetId}</TableCell>
                      <TableCell>
                        <Tooltip title={run.error ?? ''} disableHoverListener={!run.error}>
                          <Chip
                            size="small"
                            icon={
                              run.status === 'Completed' ? (
                                <CheckCircle />
                              ) : run.status === 'Failed' ? (
                                <ErrorOutline />
                              ) : (
                                <Timer />
                              )
                            }
                            label={run.status}
                            color={
                              EVAL_STATUS_TONE[run.status] === 'default'
                                ? undefined
                                : EVAL_STATUS_TONE[run.status]
                            }
                          />
                        </Tooltip>
                      </TableCell>
                      <TableCell>{formatDuration(run.durationMs)}</TableCell>
                      <TableCell>
                        {run.passedCases}/{run.totalCases}
                      </TableCell>
                      <TableCell>
                        <Typography variant="caption" color="text.disabled">
                          {relativeTime(run.startedAt)}
                        </Typography>
                      </TableCell>
                      <TableCell align="right">
                        {(run.status === 'Running' || run.status === 'Pending') && (
                          <Button
                            size="small"
                            color="error"
                            startIcon={<Stop />}
                            onClick={() => void onCancel(run.runId)}
                          >
                            Cancel
                          </Button>
                        )}
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>

      <Alert severity="info">
        Recommended workflow: select a versioned dataset, choose a benchmark, run against multiple
        models, compare scorecards, and monitor regressions before promoting changes to production.
      </Alert>
    </Stack>
  );
}
