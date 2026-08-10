'use client';

import { Box, Chip } from '@mui/material';
import { motion } from 'framer-motion';

import type { WorkflowStatus } from '@/types/dashboard';

type Tone = 'running' | 'success' | 'failed' | 'pending' | 'idle';

const TONE_BY_STATUS: Record<WorkflowStatus, Tone> = {
  Running: 'running',
  Completed: 'success',
  Failed: 'failed',
  Pending: 'pending',
  Paused: 'pending',
  Cancelled: 'idle',
};

export default function StatusChip({ status }: { status: WorkflowStatus }) {
  const tone = TONE_BY_STATUS[status] ?? 'idle';
  const isLive = tone === 'running';

  return (
    <Chip
      size="small"
      label={
        <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.625 }}>
          <Box
            component={isLive ? motion.span : 'span'}
            {...(isLive
              ? {
                  animate: { opacity: [1, 0.25, 1], scale: [1, 0.82, 1] },
                  transition: { duration: 1.6, repeat: Infinity, ease: 'easeInOut' },
                }
              : {})}
            sx={(t) => ({
              width: 6,
              height: 6,
              borderRadius: '50%',
              bgcolor: t.vars.palette.agentic[tone],
            })}
          />
          {status}
        </Box>
      }
      sx={(t) => ({
        color: t.vars.palette.agentic[tone],
        // agentic.* are plain hex, so colour-mix gives the tint without needing
        // a channel token for every status.
        bgcolor: `color-mix(in srgb, ${t.vars.palette.agentic[tone]} 12%, transparent)`,
        border: 1,
        borderColor: `color-mix(in srgb, ${t.vars.palette.agentic[tone]} 26%, transparent)`,
      })}
    />
  );
}
