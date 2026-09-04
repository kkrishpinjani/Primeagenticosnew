'use client';

/**
 * CrewAI pillar — Execution history (Sprint 22).
 *
 * Reads real `AgentRun` rows attributed to a crew (`triggered_by = "crew:<id>"`)
 * — the same ledger Observability/Agent Studio read from, filtered to this
 * pillar. Both engines land here: the native engine always did via
 * `agent_factory.execute()`, and the CrewAI engine now does too (Sprint 22's
 * persistence fix in `crewai_engine.execute()`).
 */

import * as React from 'react';
import { Box, Card, CardContent, Chip, IconButton, Stack, Tooltip, Typography } from '@mui/material';
import CheckCircleIcon from '@mui/icons-material/CheckCircle';
import ErrorOutlineIcon from '@mui/icons-material/ErrorOutline';
import HistoryIcon from '@mui/icons-material/History';
import RefreshIcon from '@mui/icons-material/Refresh';
import { motion } from 'framer-motion';

import { EmptyState } from '@/components/common/StateViews';
import { MONO_STACK } from '@/theme/theme';
import type { UseCrewAiResult } from '@/hooks/useCrewAi';

function formatDuration(ms: number): string {
  if (!ms) return '—';
  return ms < 1000 ? `${Math.round(ms)} ms` : `${(ms / 1000).toFixed(2)} s`;
}

export default function CrewAiExecutionHistory({ crewAi }: { crewAi: UseCrewAiResult }) {
  const { executions, totalExecutions, loadingExecutions, refreshExecutions } = crewAi;
  const [expanded, setExpanded] = React.useState<string | null>(null);

  return (
    <Stack spacing={2}>
      <Stack direction="row" justifyContent="space-between" alignItems="center">
        <Typography variant="body2" sx={{ color: 'text.secondary' }}>
          {totalExecutions} run{totalExecutions === 1 ? '' : 's'} across every crew, most recent first.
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
            <EmptyState icon={HistoryIcon} title="No executions yet" description="Run a crew to see its history here." dense />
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
                      {run.crewName ?? run.crewId ?? 'Unknown crew'} — {run.agentName}
                    </Typography>
                    <Typography variant="caption" sx={{ color: 'text.secondary' }}>
                      {new Date(run.createdAt).toLocaleString()}
                    </Typography>
                  </Box>
                  <Stack direction="row" spacing={1} alignItems="center">
                    <Chip
                      size="small"
                      icon={run.success ? <CheckCircleIcon sx={{ fontSize: 14 }} /> : <ErrorOutlineIcon sx={{ fontSize: 14 }} />}
                      label={run.success ? 'Succeeded' : 'Failed'}
                      color={run.success ? 'success' : 'error'}
                      variant="outlined"
                    />
                    <Typography variant="caption" sx={{ color: 'text.secondary' }}>
                      {formatDuration(run.durationMs)}
                    </Typography>
                    {run.tokensUsed > 0 && <Chip size="small" label={`${run.tokensUsed} tokens`} />}
                  </Stack>
                </Stack>

                {expanded === run.runId && (
                  <Box
                    component={motion.div}
                    initial={{ opacity: 0 }}
                    animate={{ opacity: 1 }}
                    sx={{ mt: 1.5, pt: 1.5, borderTop: 1, borderColor: 'divider', fontFamily: MONO_STACK, fontSize: '0.75rem', whiteSpace: 'pre-wrap' }}
                  >
                    <Typography variant="caption" sx={{ color: 'text.disabled', fontFamily: 'inherit', display: 'block', mb: 0.5 }}>
                      Input
                    </Typography>
                    {run.input || '—'}
                    <Typography variant="caption" sx={{ color: 'text.disabled', fontFamily: 'inherit', display: 'block', mt: 1.5, mb: 0.5 }}>
                      Output
                    </Typography>
                    {run.output || '—'}
                    {run.error && (
                      <Typography variant="caption" sx={{ color: 'error.main', display: 'block', mt: 1 }}>
                        {run.error}
                      </Typography>
                    )}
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
