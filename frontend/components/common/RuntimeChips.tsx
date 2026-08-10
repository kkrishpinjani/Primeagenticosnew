'use client';

import { Box, Chip } from '@mui/material';
import { motion } from 'framer-motion';

import type { AgentStatus, CrewStatus, ToolHealth, ToolStatus } from '@/types/agent';

type Tone = 'running' | 'success' | 'failed' | 'pending' | 'idle';

function ToneChip({
  label,
  tone,
  pulse = false,
}: {
  label: string;
  tone: Tone;
  pulse?: boolean;
}) {
  return (
    <Chip
      size="small"
      label={
        <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.625 }}>
          <Box
            component={pulse ? motion.span : 'span'}
            {...(pulse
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
          {label}
        </Box>
      }
      sx={(t) => ({
        color: t.vars.palette.agentic[tone],
        bgcolor: `color-mix(in srgb, ${t.vars.palette.agentic[tone]} 12%, transparent)`,
        border: 1,
        borderColor: `color-mix(in srgb, ${t.vars.palette.agentic[tone]} 26%, transparent)`,
      })}
    />
  );
}

const AGENT_TONE: Record<AgentStatus, Tone> = {
  Ready: 'success',
  Running: 'running',
  Disabled: 'idle',
  Failed: 'failed',
};

export function AgentStatusChip({ status }: { status: AgentStatus }) {
  return <ToneChip label={status} tone={AGENT_TONE[status]} pulse={status === 'Running'} />;
}

const CREW_TONE: Record<CrewStatus, Tone> = {
  Idle: 'idle',
  Running: 'running',
  Paused: 'pending',
  Failed: 'failed',
};

export function CrewStatusChip({ status }: { status: CrewStatus }) {
  return <ToneChip label={status} tone={CREW_TONE[status]} pulse={status === 'Running'} />;
}

const TOOL_TONE: Record<ToolStatus, Tone> = {
  Loaded: 'success',
  Disabled: 'idle',
  Failed: 'failed',
};

export function ToolStatusChip({ status }: { status: ToolStatus }) {
  return <ToneChip label={status} tone={TOOL_TONE[status]} />;
}

const HEALTH_TONE: Record<ToolHealth, Tone> = {
  Healthy: 'success',
  Degraded: 'pending',
  Down: 'failed',
};

export function ToolHealthChip({ health }: { health: ToolHealth }) {
  return <ToneChip label={health} tone={HEALTH_TONE[health]} />;
}
