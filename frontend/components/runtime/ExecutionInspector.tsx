'use client';

import * as React from 'react';
import {
  Alert,
  Box,
  Button,
  Chip,
  Divider,
  Drawer,
  Grid,
  IconButton,
  LinearProgress,
  Skeleton,
  Stack,
  Tab,
  Tabs,
  Tooltip,
  Typography,
} from '@mui/material';
import CloseIcon from '@mui/icons-material/Close';
import ReplayIcon from '@mui/icons-material/Replay';
import StopIcon from '@mui/icons-material/StopCircleOutlined';

import { EmptyState } from '@/components/common/StateViews';
import EventStream from '@/components/runtime/EventStream';
import ExecutionTimeline from '@/components/runtime/ExecutionTimeline';
import TraceViewer from '@/components/runtime/TraceViewer';
import {
  LEVEL_TONE,
  STATUS_TONE,
  formatClock,
  formatDuration,
  formatTimestamp,
} from '@/components/runtime/runtimeMeta';
import { MONO_STACK } from '@/theme/theme';
import { isTerminal, type ExecutionInspection } from '@/types/runtime';

type InspectorTab = 'timeline' | 'logs' | 'trace' | 'events' | 'metadata';

export interface ExecutionInspectorProps {
  open: boolean;
  inspection: ExecutionInspection | null;
  loading?: boolean;
  busy?: boolean;
  onClose: () => void;
  onCancel?: (executionId: string) => void;
  onRetry?: (executionId: string) => void;
}

function Field({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <Stack direction="row" justifyContent="space-between" spacing={1}>
      <Typography variant="caption" sx={{ color: 'text.disabled' }}>
        {label}
      </Typography>
      <Typography
        variant="caption"
        sx={{ fontWeight: 640, maxWidth: '62%', textAlign: 'right', wordBreak: 'break-word' }}
      >
        {value}
      </Typography>
    </Stack>
  );
}

/**
 * Everything known about one execution, in a side drawer.
 *
 * Tabs rather than one long scroll: timeline, logs, trace and events answer
 * different questions, and an operator is usually chasing exactly one of them.
 */
export default function ExecutionInspector({
  open,
  inspection,
  loading = false,
  busy = false,
  onClose,
  onCancel,
  onRetry,
}: ExecutionInspectorProps) {
  const [tab, setTab] = React.useState<InspectorTab>('timeline');

  // Reset to the overview whenever a different execution is opened.
  React.useEffect(() => {
    if (open) setTab('timeline');
  }, [open, inspection?.execution.executionId]);

  const execution = inspection?.execution ?? null;
  const finished = execution ? isTerminal(execution.status) : false;

  return (
    <Drawer
      anchor="right"
      open={open}
      onClose={onClose}
      slotProps={{ paper: { sx: { width: { xs: '100%', md: 720, xl: 860 } } } }}
    >
      <Stack sx={{ height: '100%' }}>
        <Stack
          direction="row"
          alignItems="flex-start"
          justifyContent="space-between"
          spacing={1}
          sx={{ px: 2.5, py: 2 }}
        >
          <Box sx={{ minWidth: 0 }}>
            <Typography variant="h6" noWrap>
              {execution?.workflowName ?? 'Execution'}
            </Typography>
            <Typography
              variant="caption"
              sx={{ color: 'text.disabled', fontFamily: MONO_STACK }}
            >
              {execution?.executionId ?? '—'}
            </Typography>
          </Box>
          <IconButton onClick={onClose}>
            <CloseIcon />
          </IconButton>
        </Stack>
        <Divider />

        {loading ? (
          <Stack spacing={1.5} sx={{ p: 2.5 }}>
            <Skeleton variant="rounded" height={120} />
            <Skeleton variant="rounded" height={280} />
          </Stack>
        ) : !inspection || !execution ? (
          <Box sx={{ p: 3 }}>
            <EmptyState
              title="No execution selected"
              description="Pick a run from the list to inspect its timeline, logs and trace."
            />
          </Box>
        ) : (
          <>
            {/* Summary */}
            <Box sx={{ px: 2.5, py: 2 }}>
              <Stack direction="row" spacing={1} flexWrap="wrap" useFlexGap sx={{ mb: 1.5 }}>
                <Chip
                  size="small"
                  color={
                    STATUS_TONE[execution.status] === 'default'
                      ? undefined
                      : STATUS_TONE[execution.status]
                  }
                  label={execution.status}
                />
                <Chip size="small" variant="outlined" label={execution.triggerType} />
                <Chip size="small" variant="outlined" label={execution.engine} />
                {execution.tokenUsage > 0 && (
                  <Tooltip
                    title={
                      execution.estimatedCost > 0
                        ? `Estimated cost $${execution.estimatedCost.toFixed(4)}`
                        : 'Local model — no metered cost'
                    }
                  >
                    <Chip
                      size="small"
                      variant="outlined"
                      label={`${execution.tokenUsage.toLocaleString()} tokens`}
                    />
                  </Tooltip>
                )}
                {execution.failedSteps > 0 && (
                  <Chip
                    size="small"
                    color="error"
                    variant="outlined"
                    label={`${execution.failedSteps} failed`}
                  />
                )}
                {execution.skippedSteps > 0 && (
                  <Chip
                    size="small"
                    color="warning"
                    variant="outlined"
                    label={`${execution.skippedSteps} skipped`}
                  />
                )}
              </Stack>

              {!finished && (
                <Box sx={{ mb: 1.5 }}>
                  <Stack direction="row" justifyContent="space-between" sx={{ mb: 0.5 }}>
                    <Typography variant="caption" sx={{ color: 'text.disabled' }}>
                      Progress
                    </Typography>
                    <Typography variant="caption" sx={{ fontWeight: 650 }}>
                      {Math.round(execution.progress * 100)}%
                    </Typography>
                  </Stack>
                  <LinearProgress
                    variant="determinate"
                    value={execution.progress * 100}
                    color={execution.status === 'Failed' ? 'error' : 'primary'}
                  />
                </Box>
              )}

              {execution.error && (
                <Alert
                  severity={execution.status === 'Failed' ? 'error' : 'warning'}
                  sx={{ mb: 1.5 }}
                >
                  {execution.error}
                </Alert>
              )}

              <Grid container spacing={2}>
                <Grid size={{ xs: 12, sm: 6 }}>
                  <Stack spacing={0.5}>
                    <Field label="Workflow" value={execution.workflowId} />
                    <Field label="Triggered by" value={execution.triggeredBy} />
                    <Field label="Started" value={formatTimestamp(execution.startedAt)} />
                  </Stack>
                </Grid>
                <Grid size={{ xs: 12, sm: 6 }}>
                  <Stack spacing={0.5}>
                    <Field
                      label="Finished"
                      value={
                        execution.completedAt ? formatTimestamp(execution.completedAt) : '—'
                      }
                    />
                    <Field label="Duration" value={formatDuration(execution.durationMs)} />
                    <Field label="Steps" value={execution.stepCount} />
                    <Field
                      label="Tokens"
                      value={execution.tokenUsage.toLocaleString()}
                    />
                    <Field label="Tool calls" value={execution.toolInvocations} />
                  </Stack>
                </Grid>
              </Grid>

              <Stack direction="row" spacing={1} sx={{ mt: 2 }}>
                {!finished && onCancel && (
                  <Button
                    size="small"
                    variant="outlined"
                    color="error"
                    startIcon={<StopIcon />}
                    disabled={busy}
                    onClick={() => onCancel(execution.executionId)}
                  >
                    Cancel
                  </Button>
                )}
                {finished && onRetry && (
                  <Tooltip title="Start a new run with the same input">
                    <span>
                      <Button
                        size="small"
                        variant="outlined"
                        startIcon={<ReplayIcon />}
                        disabled={busy}
                        onClick={() => onRetry(execution.executionId)}
                      >
                        Retry
                      </Button>
                    </span>
                  </Tooltip>
                )}
              </Stack>
            </Box>

            <Divider />
            <Tabs
              value={tab}
              onChange={(_, v) => setTab(v as InspectorTab)}
              variant="scrollable"
              scrollButtons="auto"
              sx={{ px: 1 }}
            >
              <Tab value="timeline" label={`Timeline (${inspection.timeline.length})`} />
              <Tab value="logs" label={`Logs (${inspection.logs.length})`} />
              <Tab value="trace" label={`Trace (${inspection.trace.length})`} />
              <Tab value="events" label={`Events (${inspection.events.length})`} />
              <Tab value="metadata" label="Input" />
            </Tabs>
            <Divider />

            <Box sx={{ flex: 1, overflowY: 'auto', p: 2.5 }}>
              {tab === 'timeline' && (
                <ExecutionTimeline
                  steps={inspection.timeline}
                  currentNodeId={execution.currentNodeId}
                />
              )}

              {tab === 'logs' &&
                (inspection.logs.length === 0 ? (
                  <EmptyState dense title="No logs" description="Nothing was logged for this run." />
                ) : (
                  <Stack spacing={0.25}>
                    {inspection.logs.map((entry) => (
                      <Stack
                        key={entry.logId}
                        direction="row"
                        spacing={1}
                        sx={{ fontFamily: MONO_STACK, fontSize: '0.73rem', py: 0.3 }}
                      >
                        <Box component="span" sx={{ color: 'text.disabled', flexShrink: 0 }}>
                          {formatClock(entry.timestamp)}
                        </Box>
                        <Chip
                          size="small"
                          variant="outlined"
                          color={LEVEL_TONE[entry.level]}
                          label={entry.level}
                          sx={{ height: 17, fontSize: '0.62rem', flexShrink: 0 }}
                        />
                        <Box component="span" sx={{ color: 'text.disabled', flexShrink: 0 }}>
                          {entry.component}
                        </Box>
                        <Box component="span" sx={{ wordBreak: 'break-word' }}>
                          {entry.message}
                        </Box>
                      </Stack>
                    ))}
                  </Stack>
                ))}

              {tab === 'trace' && (
                <TraceViewer spans={inspection.trace} logs={inspection.logs} />
              )}

              {tab === 'events' && (
                <EventStream events={inspection.events} height={420} />
              )}

              {tab === 'metadata' && (
                <Stack spacing={1.5}>
                  <Typography variant="overline" sx={{ color: 'text.secondary' }}>
                    Run input
                  </Typography>
                  <Box
                    component="pre"
                    sx={(t) => ({
                      m: 0,
                      p: 1.75,
                      borderRadius: 2,
                      border: 1,
                      borderColor: t.vars.palette.divider,
                      bgcolor: t.vars.palette.agentic.surfaceHover,
                      fontFamily: MONO_STACK,
                      fontSize: '0.75rem',
                      whiteSpace: 'pre-wrap',
                      wordBreak: 'break-word',
                    })}
                  >
                    {execution.input || '(no input supplied)'}
                  </Box>
                </Stack>
              )}
            </Box>
          </>
        )}
      </Stack>
    </Drawer>
  );
}
