'use client';

import { Box, Stack, Tooltip, Typography } from '@mui/material';

import { NODE_KINDS, NODE_META } from '@/components/workflows/nodeMeta';
import type { NodeKind } from '@/types/workflow';

export default function NodePalette({ onAdd }: { onAdd: (kind: NodeKind) => void }) {
  return (
    <Box sx={{ p: 1.5 }}>
      <Typography variant="overline" sx={{ color: 'text.disabled', px: 0.5 }}>
        Blocks
      </Typography>

      <Stack spacing={0.75} sx={{ mt: 0.75 }}>
        {NODE_KINDS.map((kind) => {
          const meta = NODE_META[kind as NodeKind];
          const Icon = meta.icon;
          return (
            <Tooltip key={kind} title={meta.hint} placement="right">
              <Stack
                direction="row"
                spacing={1.25}
                alignItems="center"
                onClick={() => onAdd(kind)}
                sx={(t) => ({
                  px: 1.25,
                  py: 0.875,
                  borderRadius: 2,
                  cursor: 'pointer',
                  border: 1,
                  borderColor: 'transparent',
                  transition: 'background-color .15s, border-color .15s',
                  '&:hover': {
                    bgcolor: t.vars.palette.agentic.surfaceHover,
                    borderColor: t.vars.palette.divider,
                  },
                })}
              >
                <Box
                  sx={(t) => ({
                    width: 26,
                    height: 26,
                    flexShrink: 0,
                    borderRadius: 1.25,
                    display: 'grid',
                    placeItems: 'center',
                    color: t.vars.palette[meta.tone].main,
                    bgcolor: `rgba(${t.vars.palette[meta.tone].mainChannel} / 0.12)`,
                  })}
                >
                  <Icon sx={{ fontSize: 15 }} />
                </Box>
                <Typography variant="body2" sx={{ fontWeight: 550 }}>
                  {meta.label}
                </Typography>
              </Stack>
            </Tooltip>
          );
        })}
      </Stack>
    </Box>
  );
}
