'use client';

import { Box, Chip, Stack, Tooltip, Typography } from '@mui/material';
import CheckCircleIcon from '@mui/icons-material/CheckCircle';
import ErrorIcon from '@mui/icons-material/Error';
import PauseCircleIcon from '@mui/icons-material/PauseCircleOutline';
import PlayCircleIcon from '@mui/icons-material/PlayCircleOutline';
import RadioButtonUncheckedIcon from '@mui/icons-material/RadioButtonUnchecked';
import ReplayIcon from '@mui/icons-material/Replay';
import type { SvgIconComponent } from '@mui/icons-material';
import { motion } from 'framer-motion';

import { EmptyState } from '@/components/common/StateViews';
import {
  STATUS_TONE,
  formatClock,
  formatDuration,
  formatTimestamp,
} from '@/components/runtime/runtimeMeta';
import type { RuntimeStatus, TimelineStep } from '@/types/runtime';

const STATUS_ICON: Record<RuntimeStatus, SvgIconComponent> = {
  Queued: RadioButtonUncheckedIcon,
  Running: PlayCircleIcon,
  Paused: PauseCircleIcon,
  Waiting: PauseCircleIcon,
  AwaitingApproval: PauseCircleIcon,
  Completed: CheckCircleIcon,
  Failed: ErrorIcon,
  Cancelled: RadioButtonUncheckedIcon,
};

export interface ExecutionTimelineProps {
  steps: TimelineStep[];
  /** Highlights the node the run is currently parked on. */
  currentNodeId?: string | null;
}

/**
 * Vertical timeline of a run, one entry per node.
 *
 * The connecting rail is drawn per-item rather than as a single background
 * line, so the last step does not trail a stub below it.
 */
export default function ExecutionTimeline({
  steps,
  currentNodeId,
}: ExecutionTimelineProps) {
  if (steps.length === 0) {
    return (
      <EmptyState
        dense
        title="No steps recorded"
        description="This execution has not walked any nodes yet."
      />
    );
  }

  const slowest = Math.max(...steps.map((s) => s.durationMs), 1);

  return (
    <Stack>
      {steps.map((step, index) => {
        const Icon = STATUS_ICON[step.status] ?? RadioButtonUncheckedIcon;
        const tone = STATUS_TONE[step.status] ?? 'default';
        const isLast = index === steps.length - 1;
        const isCurrent = Boolean(currentNodeId) && step.nodeId === currentNodeId;
        // Relative bar so the step that dominated the run is obvious at a glance.
        const share = Math.round((step.durationMs / slowest) * 100);

        return (
          <Stack
            key={step.stepId}
            component={motion.div}
            initial={{ opacity: 0, x: -10 }}
            animate={{ opacity: 1, x: 0 }}
            transition={{ duration: 0.28, delay: Math.min(index * 0.05, 0.3) }}
            direction="row"
            spacing={1.5}
          >
            {/* Rail + marker */}
            <Stack alignItems="center" sx={{ width: 26, flexShrink: 0 }}>
              <Icon
                fontSize="small"
                color={tone === 'default' ? 'disabled' : tone}
                sx={{ mt: 0.25 }}
              />
              {!isLast && (
                <Box
                  sx={(t) => ({
                    width: 2,
                    flex: 1,
                    minHeight: 34,
                    my: 0.5,
                    bgcolor: t.vars.palette.divider,
                  })}
                />
              )}
            </Stack>

            {/* Step body */}
            <Box sx={{ flex: 1, minWidth: 0, pb: isLast ? 0 : 2 }}>
              <Stack
                direction="row"
                spacing={1}
                alignItems="center"
                flexWrap="wrap"
                useFlexGap
              >
                <Typography variant="body2" sx={{ fontWeight: 650 }}>
                  {step.nodeName || step.nodeId}
                </Typography>
                <Chip size="small" variant="outlined" label={step.nodeType} />
                <Chip
                  size="small"
                  color={tone === 'default' ? undefined : tone}
                  variant="outlined"
                  label={step.status}
                />
                {isCurrent && <Chip size="small" color="primary" label="current" />}
                {step.retryCount > 0 && (
                  <Tooltip title={`Retried ${step.retryCount} time(s)`}>
                    <Chip
                      size="small"
                      color="warning"
                      variant="outlined"
                      icon={<ReplayIcon />}
                      label={step.retryCount}
                    />
                  </Tooltip>
                )}
              </Stack>

              {step.detail && (
                <Typography
                  variant="caption"
                  sx={{ color: 'text.secondary', display: 'block', mt: 0.25 }}
                >
                  {step.detail}
                </Typography>
              )}

              <Stack direction="row" spacing={1} alignItems="center" sx={{ mt: 0.75 }}>
                <Box
                  sx={(t) => ({
                    height: 4,
                    borderRadius: 2,
                    width: `${Math.max(share, 2)}%`,
                    maxWidth: 220,
                    bgcolor:
                      tone === 'default'
                        ? t.vars.palette.divider
                        : t.vars.palette[tone].main,
                    opacity: 0.75,
                  })}
                />
                <Typography variant="caption" sx={{ color: 'text.disabled' }}>
                  {formatDuration(step.durationMs)}
                </Typography>
              </Stack>

              {/* Wall-clock window for the step. Hover gives the full date; the
                  inline form stays short so the timeline reads as a sequence. */}
              <Tooltip
                title={
                  step.completedAt
                    ? `${formatTimestamp(step.startedAt)} → ${formatTimestamp(step.completedAt)}`
                    : `Started ${formatTimestamp(step.startedAt)}`
                }
              >
                <Typography
                  variant="caption"
                  sx={{ color: 'text.disabled', display: 'block', mt: 0.25 }}
                >
                  {formatClock(step.startedAt)}
                  {step.completedAt ? ` → ${formatClock(step.completedAt)}` : ' → in progress'}
                </Typography>
              </Tooltip>
            </Box>
          </Stack>
        );
      })}
    </Stack>
  );
}
