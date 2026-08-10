'use client';

import * as React from 'react';
import { Box, Chip, FormControlLabel, Stack, Switch, Typography } from '@mui/material';
import { AnimatePresence, motion } from 'framer-motion';

import { MONO_STACK } from '@/theme/theme';
import type { PlatformEvent } from '@/types/workflow';

const LEVEL_TONE = {
  info: 'running',
  success: 'success',
  warning: 'pending',
  error: 'failed',
} as const;

const CHANNELS = ['all', 'workflow', 'approval', 'system'] as const;

function timeOf(iso: string): string {
  return new Date(iso).toLocaleTimeString('en-GB', { hour12: false });
}

export default function LogViewer({ events }: { events: PlatformEvent[] }) {
  const [channel, setChannel] = React.useState<(typeof CHANNELS)[number]>('all');
  const [autoScroll, setAutoScroll] = React.useState(true);
  const endRef = React.useRef<HTMLDivElement | null>(null);

  const visible = React.useMemo(
    () => (channel === 'all' ? events : events.filter((e) => e.channel === channel)),
    [events, channel],
  );

  React.useEffect(() => {
    if (autoScroll) endRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [visible.length, autoScroll]);

  return (
    <Stack sx={{ height: '100%' }}>
      <Stack
        direction="row"
        alignItems="center"
        spacing={1}
        flexWrap="wrap"
        useFlexGap
        sx={{ mb: 1.5 }}
      >
        {CHANNELS.map((c) => (
          <Chip
            key={c}
            size="small"
            label={c}
            onClick={() => setChannel(c)}
            color={channel === c ? 'primary' : 'default'}
            variant={channel === c ? 'filled' : 'outlined'}
            sx={{ cursor: 'pointer', textTransform: 'capitalize' }}
          />
        ))}
        <Box sx={{ flex: 1 }} />
        <FormControlLabel
          control={
            <Switch
              size="small"
              checked={autoScroll}
              onChange={(e) => setAutoScroll(e.target.checked)}
            />
          }
          label={<Typography variant="caption">Auto-scroll</Typography>}
        />
      </Stack>

      <Box
        sx={(t) => ({
          flex: 1,
          minHeight: 300,
          maxHeight: 420,
          overflowY: 'auto',
          borderRadius: 2,
          border: 1,
          borderColor: t.vars.palette.divider,
          bgcolor: t.vars.palette.agentic.surfaceHover,
          p: 1.25,
          fontFamily: MONO_STACK,
          fontSize: '0.6875rem',
        })}
      >
        {visible.length === 0 ? (
          <Stack alignItems="center" justifyContent="center" sx={{ height: '100%', py: 5 }}>
            <Typography variant="caption" sx={{ color: 'text.disabled' }}>
              Waiting for events… run a workflow or decide an approval to see traffic.
            </Typography>
          </Stack>
        ) : (
          <AnimatePresence initial={false}>
            {visible.map((event) => (
              <Stack
                key={event.seq}
                component={motion.div}
                initial={{ opacity: 0, x: -8 }}
                animate={{ opacity: 1, x: 0 }}
                transition={{ duration: 0.2 }}
                direction="row"
                spacing={1}
                sx={{ py: 0.375, alignItems: 'baseline' }}
              >
                <Box component="span" sx={{ color: 'text.disabled', flexShrink: 0 }}>
                  {timeOf(event.at)}
                </Box>
                <Box
                  component="span"
                  sx={(t) => ({
                    color: t.vars.palette.agentic[LEVEL_TONE[event.level] ?? 'idle'],
                    fontWeight: 700,
                    width: 62,
                    flexShrink: 0,
                    textTransform: 'uppercase',
                  })}
                >
                  {event.level}
                </Box>
                <Box
                  component="span"
                  sx={{ color: 'text.secondary', width: 110, flexShrink: 0 }}
                >
                  {event.source.slice(0, 16)}
                </Box>
                <Box component="span" sx={{ color: 'text.primary', minWidth: 0 }}>
                  {event.message}
                </Box>
              </Stack>
            ))}
          </AnimatePresence>
        )}
        <div ref={endRef} />
      </Box>
    </Stack>
  );
}
