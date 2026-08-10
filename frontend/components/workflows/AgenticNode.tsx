'use client';

import * as React from 'react';
import { Box, Chip, Stack, Typography } from '@mui/material';
import { Handle, Position, type NodeProps } from '@xyflow/react';

import { NODE_META } from '@/components/workflows/nodeMeta';
import type { AgenticNodeData } from '@/types/workflow';

/** Per-node live state pushed in from the active run. */
export type NodeRunState = 'idle' | 'ok' | 'error' | 'waiting' | 'running';

export interface AgenticNodeProps extends Record<string, unknown> {
  kind: AgenticNodeData['kind'];
  label: string;
  ref?: string | null;
  description?: string;
  refLabel?: string;
  runState?: NodeRunState;
}

const RUN_TONE: Record<NodeRunState, string | null> = {
  idle: null,
  ok: 'success',
  error: 'error',
  waiting: 'warning',
  running: 'primary',
};

function AgenticNode({ data, selected }: NodeProps) {
  const node = data as AgenticNodeProps;
  const meta = NODE_META[node.kind] ?? NODE_META.notification;
  const Icon = meta.icon;
  const runState = node.runState ?? 'idle';
  const runTone = RUN_TONE[runState];

  return (
    <Box
      sx={(t) => ({
        width: 210,
        borderRadius: 2.5,
        border: 2,
        borderColor: selected
          ? t.vars.palette.primary.main
          : runTone
            ? t.vars.palette[runTone as 'success'].main
            : t.vars.palette.divider,
        bgcolor: t.vars.palette.background.paper,
        boxShadow: selected
          ? `0 0 0 4px rgba(${t.vars.palette.primary.mainChannel} / 0.16)`
          : '0 1px 3px rgba(15,23,42,.08)',
        transition: 'border-color .2s, box-shadow .2s',
        overflow: 'hidden',
      })}
    >
      <Handle type="target" position={Position.Left} style={{ width: 9, height: 9 }} />

      {/* Kind accent */}
      <Box
        sx={(t) => ({
          height: 3,
          bgcolor: t.vars.palette[meta.tone].main,
        })}
      />

      <Stack direction="row" spacing={1.25} sx={{ p: 1.25 }} alignItems="flex-start">
        <Box
          sx={(t) => ({
            width: 30,
            height: 30,
            flexShrink: 0,
            borderRadius: 1.5,
            display: 'grid',
            placeItems: 'center',
            color: t.vars.palette[meta.tone].main,
            bgcolor: `rgba(${t.vars.palette[meta.tone].mainChannel} / 0.12)`,
          })}
        >
          <Icon sx={{ fontSize: 17 }} />
        </Box>

        <Box sx={{ minWidth: 0, flex: 1 }}>
          <Typography
            variant="caption"
            sx={{ color: 'text.disabled', textTransform: 'uppercase', fontSize: '0.5625rem', fontWeight: 700, letterSpacing: '0.06em' }}
          >
            {meta.label}
          </Typography>
          <Typography variant="body2" sx={{ fontWeight: 650, lineHeight: 1.3 }} noWrap>
            {node.label}
          </Typography>
          {node.refLabel && (
            <Typography variant="caption" sx={{ color: 'text.secondary' }} noWrap display="block">
              {node.refLabel}
            </Typography>
          )}
        </Box>
      </Stack>

      {runState !== 'idle' && (
        <Box sx={{ px: 1.25, pb: 1.25 }}>
          <Chip
            size="small"
            color={runTone as 'success'}
            variant="outlined"
            label={
              runState === 'ok'
                ? 'Completed'
                : runState === 'error'
                  ? 'Failed'
                  : runState === 'waiting'
                    ? 'Awaiting approval'
                    : 'Running'
            }
            sx={{ width: '100%' }}
          />
        </Box>
      )}

      <Handle type="source" position={Position.Right} style={{ width: 9, height: 9 }} />
    </Box>
  );
}

export default React.memo(AgenticNode);
