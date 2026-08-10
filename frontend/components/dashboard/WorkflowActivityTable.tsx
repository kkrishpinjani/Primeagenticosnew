'use client';

import { Box, Stack, Typography } from '@mui/material';
import { motion } from 'framer-motion';

import StatusChip from '@/components/common/StatusChip';
import { EmptyState } from '@/components/common/StateViews';
import type { WorkflowSummary } from '@/types/dashboard';

export default function WorkflowActivityTable({ rows }: { rows: WorkflowSummary[] }) {
  if (rows.length === 0) {
    return (
      <EmptyState
        dense
        title="No workflow activity yet"
        description="Runs you trigger from the Workflow Studio will stream in here."
      />
    );
  }

  return (
    <Stack>
      {rows.map((row, i) => (
        <Stack
          key={row.workflowId}
          component={motion.div}
          initial={{ opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.3, delay: i * 0.06 }}
          direction="row"
          alignItems="center"
          spacing={2}
          sx={{
            py: 1.5,
            px: 1,
            mx: -1,
            borderRadius: 2,
            borderBottom: i < rows.length - 1 ? 1 : 0,
            borderColor: 'divider',
            transition: 'background-color .16s',
            '&:hover': { bgcolor: (t) => t.vars.palette.agentic.surfaceHover },
          }}
        >
          <Box sx={{ flex: 1, minWidth: 0 }}>
            <Typography variant="body2" sx={{ fontWeight: 600 }} noWrap>
              {row.name}
            </Typography>
            <Typography variant="caption" sx={{ color: 'text.disabled' }} noWrap>
              {row.owner} · {row.workflowId}
            </Typography>
          </Box>

          <Typography
            variant="caption"
            sx={{
              color: 'text.secondary',
              fontVariantNumeric: 'tabular-nums',
              display: { xs: 'none', sm: 'block' },
            }}
          >
            {row.duration}
          </Typography>

          <StatusChip status={row.status} />
        </Stack>
      ))}
    </Stack>
  );
}
