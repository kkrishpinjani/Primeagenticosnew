'use client';

/**
 * DSPy pillar — Logs (Sprint 23). Reads the durable `event_records` table
 * filtered to `channel="dspy"` — real events published by `dspy_engine.py`
 * on every execute/evaluate/optimize call. Polls every few seconds while
 * this tab is open, same precedent as `CrewAiLogs.tsx`.
 */

import * as React from 'react';
import { Box, Card, CardContent, Chip, Stack, Typography } from '@mui/material';
import ArticleIcon from '@mui/icons-material/Article';
import { motion } from 'framer-motion';

import { EmptyState } from '@/components/common/StateViews';
import type { UseDspyResult } from '@/hooks/useDspy';

const LEVEL_COLOR: Record<string, 'default' | 'success' | 'warning' | 'error' | 'info'> = {
  info: 'info',
  success: 'success',
  warning: 'warning',
  error: 'error',
};

export default function DspyLogs({ dspy }: { dspy: UseDspyResult }) {
  const { logs, loadingLogs, refreshLogs } = dspy;

  React.useEffect(() => {
    void refreshLogs();
    const id = setInterval(() => void refreshLogs(), 5000);
    return () => clearInterval(id);
  }, [refreshLogs]);

  return (
    <Stack spacing={2}>
      <Stack direction="row" justifyContent="space-between" alignItems="center">
        <Typography variant="body2" sx={{ color: 'text.secondary' }}>
          Live feed of the &quot;dspy&quot; channel — refreshes automatically every 5 seconds.
        </Typography>
        {loadingLogs && (
          <Box component={motion.div} animate={{ opacity: [1, 0.4, 1] }} transition={{ duration: 1.2, repeat: Infinity }}>
            <Typography variant="caption" sx={{ color: 'text.disabled' }}>
              Refreshing…
            </Typography>
          </Box>
        )}
      </Stack>

      {logs.length === 0 ? (
        <Card>
          <CardContent>
            <EmptyState icon={ArticleIcon} title="No DSPy events yet" description="Events appear here when a program is executed, evaluated or optimized." dense />
          </CardContent>
        </Card>
      ) : (
        <Stack spacing={0.75}>
          {logs.map((event) => (
            <Card key={event.id} variant="outlined" sx={{ px: 1.5, py: 1 }}>
              <Stack direction="row" spacing={1.5} alignItems="flex-start">
                <Chip size="small" label={event.level} color={LEVEL_COLOR[event.level] ?? 'default'} variant="outlined" sx={{ mt: 0.25 }} />
                <Box sx={{ minWidth: 0, flex: 1 }}>
                  <Typography variant="body2">{event.message}</Typography>
                  <Typography variant="caption" sx={{ color: 'text.disabled' }}>
                    {event.source} • {new Date(event.createdAt).toLocaleString()}
                  </Typography>
                </Box>
              </Stack>
            </Card>
          ))}
        </Stack>
      )}
    </Stack>
  );
}
