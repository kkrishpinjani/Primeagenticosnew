'use client';

import * as React from 'react';
import {
  Alert,
  Box,
  Button,
  Card,
  CardContent,
  Chip,
  Divider,
  FormControlLabel,
  Grid,
  IconButton,
  MenuItem,
  Skeleton,
  Stack,
  Switch,
  TextField,
  Tooltip,
  Typography,
} from '@mui/material';
import DeleteIcon from '@mui/icons-material/DeleteOutline';
import ScienceIcon from '@mui/icons-material/Science';
import { motion } from 'framer-motion';

import { EmptyState } from '@/components/common/StateViews';
import { MONO_STACK } from '@/theme/theme';
import type {
  EvaluationRunRequest,
  EvaluationSummary,
  RetrievalEvaluation,
} from '@/types/knowledge';

const METRIC_HINT: Record<string, string> = {
  Precision: 'Of what was retrieved, how much was relevant',
  Recall: 'Of all known-relevant records, how many were retrieved',
  MRR: 'Reciprocal rank of the first relevant hit — rewards ranking it early',
  nDCG: 'Ranking quality, discounted by position, against the ideal order',
};

function pct(value: number): string {
  return `${(value * 100).toFixed(0)}%`;
}

/** Green above 0.8, amber above 0.5, red below. */
function toneFor(value: number): 'success' | 'warning' | 'error' {
  return value >= 0.8 ? 'success' : value >= 0.5 ? 'warning' : 'error';
}

export interface EvaluationPanelProps {
  evaluations: RetrievalEvaluation[];
  summary: EvaluationSummary | null;
  loading?: boolean;
  onRun: (request: EvaluationRunRequest) => Promise<RetrievalEvaluation>;
  onDelete: (evaluationId: string) => Promise<void>;
}

/**
 * Score retrieval quality against known-relevant records.
 *
 * All four metrics need ground truth. A run without it is still recorded (the
 * retrieved ids are useful on their own) but is flagged unjudged, and its zero
 * scores are never averaged into the summary.
 */
export default function EvaluationPanel({
  evaluations,
  summary,
  loading = false,
  onRun,
  onDelete,
}: EvaluationPanelProps) {
  const [query, setQuery] = React.useState('');
  const [expected, setExpected] = React.useState('');
  const [topK, setTopK] = React.useState(5);
  const [hybrid, setHybrid] = React.useState(true);
  const [running, setRunning] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);

  const run = async () => {
    if (!query.trim()) return;
    setRunning(true);
    setError(null);
    try {
      await onRun({
        query: query.trim(),
        expectedIds: expected
          .split(/[\s,]+/)
          .map((s) => s.trim())
          .filter(Boolean),
        topK,
        hybrid,
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Evaluation failed');
    } finally {
      setRunning(false);
    }
  };

  const metrics = summary
    ? [
        { label: 'Precision', value: summary.avgPrecision },
        { label: 'Recall', value: summary.avgRecall },
        { label: 'MRR', value: summary.avgMrr },
        { label: 'nDCG', value: summary.avgNdcg },
      ]
    : [];

  return (
    <Stack spacing={2.5}>
      {/* Averages across judged runs */}
      {summary && summary.judgedRuns > 0 && (
        <Grid container spacing={2.5}>
          {metrics.map((m, i) => (
            <Grid key={m.label} size={{ xs: 6, md: 3 }}>
              <Card
                component={motion.div}
                initial={{ opacity: 0, y: 12 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.3, delay: i * 0.05 }}
              >
                <CardContent sx={{ p: 2 }}>
                  <Tooltip title={METRIC_HINT[m.label]}>
                    <Typography variant="caption" sx={{ color: 'text.secondary' }}>
                      {m.label}
                    </Typography>
                  </Tooltip>
                  <Typography
                    variant="h5"
                    sx={{ fontWeight: 750, mt: 0.5, color: `${toneFor(m.value)}.main` }}
                  >
                    {pct(m.value)}
                  </Typography>
                  <Typography variant="caption" sx={{ color: 'text.disabled' }}>
                    over {summary.judgedRuns} judged run
                    {summary.judgedRuns === 1 ? '' : 's'}
                  </Typography>
                </CardContent>
              </Card>
            </Grid>
          ))}
        </Grid>
      )}

      {/* Run a new evaluation */}
      <Card>
        <CardContent>
          <Stack spacing={2}>
            <Box>
              <Typography variant="h6">Run an evaluation</Typography>
              <Typography variant="caption" sx={{ color: 'text.secondary' }}>
                Supply the memory ids you consider correct. Without them the run is
                recorded but cannot be scored.
              </Typography>
            </Box>

            <TextField
              fullWidth
              label="Query"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="The question you want retrieval to answer well"
            />

            <TextField
              fullWidth
              label="Known-relevant memory ids"
              value={expected}
              onChange={(e) => setExpected(e.target.value)}
              placeholder="mem_a1b2c3, mem_d4e5f6"
              helperText="Comma or space separated. Copy ids from the Library or Search tab."
              slotProps={{ input: { sx: { fontFamily: MONO_STACK, fontSize: '0.8125rem' } } }}
            />

            <Stack direction={{ xs: 'column', sm: 'row' }} spacing={2} alignItems="center">
              <TextField
                select
                label="Top K"
                value={topK}
                onChange={(e) => setTopK(Number(e.target.value))}
                sx={{ minWidth: 110 }}
              >
                {[3, 5, 10, 20].map((n) => (
                  <MenuItem key={n} value={n}>
                    {n}
                  </MenuItem>
                ))}
              </TextField>

              <FormControlLabel
                control={
                  <Switch
                    size="small"
                    checked={hybrid}
                    onChange={(e) => setHybrid(e.target.checked)}
                  />
                }
                label={<Typography variant="body2">Hybrid retrieval</Typography>}
              />

              <Box sx={{ flex: 1 }} />

              <Button
                startIcon={<ScienceIcon />}
                onClick={run}
                disabled={running || !query.trim()}
              >
                {running ? 'Scoring…' : 'Run evaluation'}
              </Button>
            </Stack>

            {error && <Alert severity="error">{error}</Alert>}
          </Stack>
        </CardContent>
      </Card>

      {/* History */}
      {loading ? (
        <Stack spacing={1.5}>
          {Array.from({ length: 3 }).map((_, i) => (
            <Skeleton key={i} variant="rounded" height={96} />
          ))}
        </Stack>
      ) : evaluations.length === 0 ? (
        <Card>
          <CardContent>
            <EmptyState
              dense
              icon={ScienceIcon}
              title="No evaluations yet"
              description="Run one above to measure how well retrieval answers a question you care about."
            />
          </CardContent>
        </Card>
      ) : (
        <Stack spacing={1.5}>
          {evaluations.map((e, i) => (
            <Card
              key={e.evaluationId}
              component={motion.div}
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.28, delay: Math.min(i * 0.04, 0.24) }}
            >
              <CardContent sx={{ p: 2 }}>
                <Stack direction="row" spacing={1.5} alignItems="flex-start">
                  <Box sx={{ flex: 1, minWidth: 0 }}>
                    <Typography variant="body2" sx={{ fontWeight: 650 }}>
                      {e.query}
                    </Typography>

                    <Stack
                      direction="row"
                      spacing={0.75}
                      sx={{ mt: 1 }}
                      flexWrap="wrap"
                      useFlexGap
                    >
                      {e.judged ? (
                        <>
                          <Chip size="small" color={toneFor(e.precision)} label={`P ${pct(e.precision)}`} />
                          <Chip size="small" color={toneFor(e.recall)} label={`R ${pct(e.recall)}`} />
                          <Chip size="small" color={toneFor(e.mrr)} label={`MRR ${e.mrr.toFixed(2)}`} />
                          <Chip size="small" color={toneFor(e.ndcg)} label={`nDCG ${e.ndcg.toFixed(2)}`} />
                        </>
                      ) : (
                        <Tooltip title="No known-relevant ids were supplied, so this run cannot be scored">
                          <Chip size="small" variant="outlined" color="warning" label="unjudged" />
                        </Tooltip>
                      )}
                      <Chip size="small" variant="outlined" label={`top ${e.topK}`} />
                      <Chip
                        size="small"
                        variant="outlined"
                        label={e.hybrid ? 'hybrid' : 'semantic'}
                      />
                      <Chip size="small" variant="outlined" label={`${e.latencyMs} ms`} />
                    </Stack>

                    <Typography
                      variant="caption"
                      sx={{ color: 'text.disabled', display: 'block', mt: 0.75 }}
                    >
                      retrieved {e.retrievedIds.length} · expected {e.expectedIds.length}
                    </Typography>
                  </Box>

                  <Tooltip title="Delete run">
                    <IconButton
                      size="small"
                      color="error"
                      onClick={() => void onDelete(e.evaluationId)}
                    >
                      <DeleteIcon fontSize="small" />
                    </IconButton>
                  </Tooltip>
                </Stack>
              </CardContent>
            </Card>
          ))}
        </Stack>
      )}
    </Stack>
  );
}
