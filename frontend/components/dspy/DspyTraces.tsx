'use client';

/**
 * DSPy pillar — Traces / Execution tab (Sprint 23).
 *
 * Reads real `DspyExecution` rows across every program (`/dspy/executions`)
 * — expanding a run renders the exact per-module LM call trace the sidecar
 * returned (see `dspy_runner/runner.py::extract_trace`), same "expand a
 * real row" precedent as `CrewAiExecutionHistory.tsx`.
 */

import * as React from 'react';
import { Box, Card, CardContent, Chip, IconButton, Stack, Tooltip, Typography } from '@mui/material';
import CheckCircleIcon from '@mui/icons-material/CheckCircle';
import ErrorOutlineIcon from '@mui/icons-material/ErrorOutline';
import HistoryIcon from '@mui/icons-material/History';
import RefreshIcon from '@mui/icons-material/Refresh';
import { motion } from 'framer-motion';

import { EmptyState } from '@/components/common/StateViews';
import { TraceStep } from '@/components/dspy/DspyExecutionConsole';
import type { UseDspyResult } from '@/hooks/useDspy';

function formatDuration(ms: number): string {
  if (!ms) return '—';
  return ms < 1000 ? `${Math.round(ms)} ms` : `${(ms / 1000).toFixed(2)} s`;
}

export default function DspyTraces({ dspy }: { dspy: UseDspyResult }) {
  const { executions, totalExecutions, loadingExecutions, refreshExecutions } = dspy;
  const [expanded, setExpanded] = React.useState<string | null>(null);

  return (
    <Stack spacing={2}>
      <Stack direction="row" justifyContent="space-between" alignItems="center">
        <Typography variant="body2" sx={{ color: 'text.secondary' }}>
          {totalExecutions} execution{totalExecutions === 1 ? '' : 's'} across every program, most recent first.
        </Typography>
        <Tooltip title="Refresh">
          <IconButton size="small" onClick={() => refreshExecutions()} disabled={loadingExecutions}>
            <RefreshIcon fontSize="small" />
          </IconButton>
        </Tooltip>
      </Stack>

      {executions.length === 0 ? (
        <Card>
          <CardContent>
            <EmptyState icon={HistoryIcon} title="No executions yet" description="Execute a program from the Console to see its trace here." dense />
          </CardContent>
        </Card>
      ) : (
        <Stack spacing={1}>
          {executions.map((run, i) => (
            <Card
              key={run.runId}
              component={motion.div}
              initial={{ opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: Math.min(i, 10) * 0.03 }}
              variant="outlined"
              sx={{ cursor: 'pointer' }}
              onClick={() => setExpanded((current) => (current === run.runId ? null : run.runId))}
            >
              <CardContent sx={{ pb: expanded === run.runId ? 1 : 2 }}>
                <Stack direction={{ xs: 'column', md: 'row' }} justifyContent="space-between" spacing={1}>
                  <Box sx={{ minWidth: 0 }}>
                    <Typography variant="body2" sx={{ fontWeight: 600 }} noWrap>
                      {run.programName}
                      {run.triggeredBy && (
                        <Typography component="span" variant="caption" sx={{ color: 'text.disabled', ml: 1 }}>
                          via {run.triggeredBy}
                        </Typography>
                      )}
                    </Typography>
                    <Typography variant="caption" sx={{ color: 'text.secondary' }}>
                      {new Date(run.createdAt).toLocaleString()}
                    </Typography>
                  </Box>
                  <Stack direction="row" spacing={1} alignItems="center">
                    <Chip size="small" icon={run.success ? <CheckCircleIcon sx={{ fontSize: 14 }} /> : <ErrorOutlineIcon sx={{ fontSize: 14 }} />} label={run.success ? 'Succeeded' : 'Failed'} color={run.success ? 'success' : 'error'} variant="outlined" />
                    <Typography variant="caption" sx={{ color: 'text.secondary' }}>
                      {formatDuration(run.durationMs)}
                    </Typography>
                    {run.tokensUsed > 0 && <Chip size="small" label={`${run.tokensUsed} tokens`} />}
                  </Stack>
                </Stack>

                {expanded === run.runId && (
                  <Box component={motion.div} initial={{ opacity: 0 }} animate={{ opacity: 1 }} sx={{ mt: 1.5, pt: 1.5, borderTop: 1, borderColor: 'divider' }}>
                    <Stack spacing={1.5}>
                      <Box>
                        <Typography variant="caption" sx={{ color: 'text.disabled', display: 'block', mb: 0.5 }}>
                          Input
                        </Typography>
                        <Box component="pre" sx={{ fontSize: 12, fontFamily: 'monospace', whiteSpace: 'pre-wrap', m: 0 }}>
                          {JSON.stringify(run.input, null, 2)}
                        </Box>
                      </Box>
                      <Box>
                        <Typography variant="caption" sx={{ color: 'text.disabled', display: 'block', mb: 0.5 }}>
                          Output
                        </Typography>
                        <Box component="pre" sx={{ fontSize: 12, fontFamily: 'monospace', whiteSpace: 'pre-wrap', m: 0 }}>
                          {JSON.stringify(run.output, null, 2)}
                        </Box>
                      </Box>
                      {run.error && (
                        <Typography variant="caption" sx={{ color: 'error.main' }}>
                          {run.error}
                        </Typography>
                      )}
                      {run.trace.length > 0 && (
                        <Stack spacing={1}>
                          <Typography variant="caption" sx={{ fontWeight: 700 }}>
                            Trace
                          </Typography>
                          {run.trace.map((step, si) => (
                            <TraceStep key={si} step={step} index={si} />
                          ))}
                        </Stack>
                      )}
                    </Stack>
                  </Box>
                )}
              </CardContent>
            </Card>
          ))}
        </Stack>
      )}
    </Stack>
  );
}
