'use client';

import { Box, Chip, Stack, Typography } from '@mui/material';
import { motion } from 'framer-motion';

import { NODE_META } from '@/components/workflows/nodeMeta';
import { EmptyState } from '@/components/common/StateViews';
import type { NodeKind, WorkflowRun } from '@/types/workflow';

/** Step status → `palette.agentic` key (note: `failed`/`pending`, not `error`/`warning`). */
const STEP_TONE = {
  ok: 'success',
  error: 'failed',
  waiting: 'pending',
  skipped: 'idle',
} as const;

export default function RunTimeline({ run }: { run: WorkflowRun | null }) {
  if (!run) {
    return (
      <EmptyState
        dense
        title="No run yet"
        description="Execute the workflow to see each node's result here."
      />
    );
  }

  return (
    <Stack spacing={1.5}>
      <Stack direction="row" spacing={1} flexWrap="wrap" useFlexGap>
        <Chip
          size="small"
          color={
            run.status === 'Completed'
              ? 'success'
              : run.status === 'Failed'
                ? 'error'
                : run.status === 'AwaitingApproval'
                  ? 'warning'
                  : 'default'
          }
          label={run.status === 'AwaitingApproval' ? 'Awaiting approval' : run.status}
        />
        <Chip size="small" variant="outlined" label={`${run.steps.length} steps`} />
        {run.durationMs > 0 && (
          <Chip size="small" variant="outlined" label={`${run.durationMs} ms`} />
        )}
        <Chip size="small" variant="outlined" label={run.trigger} />
      </Stack>

      {run.error && (
        <Typography variant="caption" sx={{ color: 'error.main' }}>
          {run.error}
        </Typography>
      )}

      <Stack sx={{ position: 'relative' }}>
        <Box
          sx={{
            position: 'absolute',
            left: 13,
            top: 14,
            bottom: 14,
            width: '2px',
            bgcolor: 'divider',
          }}
        />

        {run.steps.map((step, i) => {
          const meta = NODE_META[step.kind as NodeKind] ?? NODE_META.notification;
          const Icon = meta.icon;
          const tone = STEP_TONE[step.status] ?? 'idle';

          return (
            <Stack
              key={`${step.nodeId}-${i}`}
              component={motion.div}
              initial={{ opacity: 0, x: -10 }}
              animate={{ opacity: 1, x: 0 }}
              transition={{ duration: 0.3, delay: i * 0.07 }}
              direction="row"
              spacing={1.5}
              sx={{ py: 1, position: 'relative' }}
            >
              <Box
                sx={(t) => ({
                  width: 28,
                  height: 28,
                  flexShrink: 0,
                  borderRadius: '50%',
                  display: 'grid',
                  placeItems: 'center',
                  bgcolor: t.vars.palette.background.paper,
                  color:
                    tone === 'idle'
                      ? t.vars.palette.text.disabled
                      : t.vars.palette.agentic[tone],
                  border: 2,
                  borderColor:
                    tone === 'idle'
                      ? t.vars.palette.divider
                      : `color-mix(in srgb, ${t.vars.palette.agentic[tone]} 40%, transparent)`,
                  zIndex: 1,
                })}
              >
                <Icon sx={{ fontSize: 13 }} />
              </Box>

              <Box sx={{ minWidth: 0, flex: 1, pt: 0.25 }}>
                <Stack direction="row" spacing={1} alignItems="baseline">
                  <Typography variant="body2" sx={{ fontWeight: 620 }} noWrap>
                    {step.label}
                  </Typography>
                  {step.durationMs > 0 && (
                    <Typography
                      variant="caption"
                      sx={{ color: 'text.disabled', fontVariantNumeric: 'tabular-nums' }}
                    >
                      {step.durationMs} ms
                    </Typography>
                  )}
                </Stack>
                <Typography variant="caption" sx={{ color: 'text.secondary' }}>
                  {step.detail}
                </Typography>
              </Box>
            </Stack>
          );
        })}
      </Stack>
    </Stack>
  );
}
