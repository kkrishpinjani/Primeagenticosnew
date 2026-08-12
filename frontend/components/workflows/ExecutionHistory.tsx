'use client';

import * as React from 'react';
import {
  Box,
  Button,
  Chip,
  Divider,
  Drawer,
  IconButton,
  Skeleton,
  Stack,
  Tooltip,
  Typography,
} from '@mui/material';
import CloseIcon from '@mui/icons-material/Close';
import PauseIcon from '@mui/icons-material/PauseCircleOutline';
import PlayArrowIcon from '@mui/icons-material/PlayCircleOutline';
import RefreshIcon from '@mui/icons-material/Refresh';
import StopIcon from '@mui/icons-material/StopCircleOutlined';
import { motion } from 'framer-motion';

import { EmptyState } from '@/components/common/StateViews';
import RunTimeline from '@/components/workflows/RunTimeline';
import { MONO_STACK } from '@/theme/theme';
import type { RunStatus, WorkflowRun } from '@/types/workflow';

const STATUS_COLOR: Record<
  RunStatus,
  'primary' | 'warning' | 'success' | 'error' | 'default'
> = {
  Running: 'primary',
  Paused: 'warning',
  AwaitingApproval: 'warning',
  Completed: 'success',
  Failed: 'error',
  Cancelled: 'default',
};

/** A run in one of these states can still be acted on. */
const OPEN_STATES: RunStatus[] = ['Running', 'Paused', 'AwaitingApproval'];

function formatDuration(ms: number): string {
  if (!ms) return '—';
  if (ms < 1000) return `${ms}ms`;
  if (ms < 60_000) return `${(ms / 1000).toFixed(1)}s`;
  return `${Math.floor(ms / 60_000)}m ${Math.round((ms % 60_000) / 1000)}s`;
}

function formatWhen(iso: string): string {
  const date = new Date(iso);
  return Number.isNaN(date.getTime()) ? iso : date.toLocaleString();
}

export interface ExecutionHistoryProps {
  open: boolean;
  workflowName?: string;
  runs: WorkflowRun[];
  loading?: boolean;
  busyRunId?: string | null;
  onClose: () => void;
  onRefresh: () => void;
  onPause?: (runId: string) => void;
  onResume?: (runId: string) => void;
  onCancel?: (runId: string) => void;
}

/**
 * Run history for one workflow, with the runtime controls for any run that has
 * not reached a terminal state. Selecting a run expands its node-by-node
 * timeline using the same component the Studio shows after a live run.
 */
export default function ExecutionHistory({
  open,
  workflowName,
  runs,
  loading = false,
  busyRunId = null,
  onClose,
  onRefresh,
  onPause,
  onResume,
  onCancel,
}: ExecutionHistoryProps) {
  const [expandedId, setExpandedId] = React.useState<string | null>(null);

  // Collapse when the drawer reopens, so it never shows a stale selection.
  React.useEffect(() => {
    if (open) setExpandedId(null);
  }, [open]);

  const expanded = runs.find((r) => r.runId === expandedId) ?? null;

  return (
    <Drawer
      anchor="right"
      open={open}
      onClose={onClose}
      slotProps={{ paper: { sx: { width: { xs: '100%', sm: 560, lg: 680 } } } }}
    >
      <Stack sx={{ height: '100%' }}>
        <Stack
          direction="row"
          alignItems="center"
          justifyContent="space-between"
          sx={{ px: 2.5, py: 2 }}
        >
          <Box sx={{ minWidth: 0 }}>
            <Typography variant="h6">Execution history</Typography>
            <Typography variant="caption" sx={{ color: 'text.secondary' }} noWrap>
              {workflowName ?? 'All workflows'} · {runs.length} run
              {runs.length === 1 ? '' : 's'}
            </Typography>
          </Box>
          <Stack direction="row" spacing={0.5}>
            <Tooltip title="Refresh">
              <span>
                <IconButton onClick={onRefresh} disabled={loading}>
                  <RefreshIcon />
                </IconButton>
              </span>
            </Tooltip>
            <IconButton onClick={onClose}>
              <CloseIcon />
            </IconButton>
          </Stack>
        </Stack>
        <Divider />

        <Box sx={{ flex: 1, overflowY: 'auto', p: 2.5 }}>
          {loading ? (
            <Stack spacing={1.5}>
              {Array.from({ length: 4 }).map((_, i) => (
                <Skeleton key={i} variant="rounded" height={96} />
              ))}
            </Stack>
          ) : runs.length === 0 ? (
            <EmptyState
              title="No runs yet"
              description="Execute this workflow and its run history will build up here."
            />
          ) : (
            <Stack spacing={1.5}>
              {runs.map((run, i) => {
                const isOpen = OPEN_STATES.includes(run.status);
                const busy = busyRunId === run.runId;

                return (
                  <Box
                    key={run.runId}
                    component={motion.div}
                    initial={{ opacity: 0, y: 10 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ duration: 0.28, delay: Math.min(i * 0.04, 0.24) }}
                    sx={(t) => ({
                      border: 1,
                      borderColor:
                        expandedId === run.runId
                          ? t.vars.palette.primary.main
                          : t.vars.palette.divider,
                      borderRadius: 2,
                      overflow: 'hidden',
                    })}
                  >
                    <Box
                      role="button"
                      tabIndex={0}
                      onClick={() =>
                        setExpandedId((prev) => (prev === run.runId ? null : run.runId))
                      }
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault();
                          setExpandedId((prev) => (prev === run.runId ? null : run.runId));
                        }
                      }}
                      sx={(t) => ({
                        px: 2,
                        py: 1.5,
                        cursor: 'pointer',
                        '&:hover': { bgcolor: t.vars.palette.agentic.surfaceHover },
                      })}
                    >
                      <Stack direction="row" spacing={1} alignItems="center">
                        <Chip
                          size="small"
                          color={STATUS_COLOR[run.status]}
                          variant="outlined"
                          label={run.status}
                        />
                        <Typography
                          variant="caption"
                          sx={{ fontFamily: MONO_STACK, color: 'text.disabled' }}
                        >
                          {run.runId}
                        </Typography>
                        <Box sx={{ flex: 1 }} />
                        <Typography variant="caption" sx={{ color: 'text.disabled' }}>
                          {formatDuration(run.durationMs)}
                        </Typography>
                      </Stack>

                      <Stack
                        direction="row"
                        spacing={1}
                        alignItems="center"
                        sx={{ mt: 0.75 }}
                        flexWrap="wrap"
                        useFlexGap
                      >
                        <Typography variant="caption" sx={{ color: 'text.secondary' }}>
                          {formatWhen(run.startedAt)} · via {run.trigger}
                        </Typography>
                        <Chip
                          size="small"
                          variant="outlined"
                          label={`${run.steps.length} step${run.steps.length === 1 ? '' : 's'}`}
                        />
                      </Stack>

                      {run.error && (
                        <Typography
                          variant="caption"
                          sx={{
                            color: run.status === 'Failed' ? 'error.main' : 'warning.main',
                            display: 'block',
                            mt: 0.5,
                          }}
                        >
                          {run.error}
                        </Typography>
                      )}

                      {isOpen && (
                        <Stack direction="row" spacing={1} sx={{ mt: 1.25 }}>
                          {run.status !== 'Paused' && onPause && (
                            <Button
                              size="small"
                              variant="outlined"
                              color="warning"
                              startIcon={<PauseIcon />}
                              disabled={busy}
                              onClick={(e) => {
                                e.stopPropagation();
                                onPause(run.runId);
                              }}
                            >
                              Pause
                            </Button>
                          )}
                          {run.status === 'Paused' && onResume && (
                            <Button
                              size="small"
                              variant="outlined"
                              color="success"
                              startIcon={<PlayArrowIcon />}
                              disabled={busy}
                              onClick={(e) => {
                                e.stopPropagation();
                                onResume(run.runId);
                              }}
                            >
                              Resume
                            </Button>
                          )}
                          {onCancel && (
                            <Button
                              size="small"
                              variant="outlined"
                              color="error"
                              startIcon={<StopIcon />}
                              disabled={busy}
                              onClick={(e) => {
                                e.stopPropagation();
                                onCancel(run.runId);
                              }}
                            >
                              Cancel
                            </Button>
                          )}
                        </Stack>
                      )}
                    </Box>

                    {expandedId === run.runId && (
                      <>
                        <Divider />
                        <Box sx={{ p: 2 }}>
                          <RunTimeline run={expanded} />
                        </Box>
                      </>
                    )}
                  </Box>
                );
              })}
            </Stack>
          )}
        </Box>
      </Stack>
    </Drawer>
  );
}
