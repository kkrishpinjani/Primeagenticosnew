'use client';

import * as React from 'react';
import {
  Box,
  Chip,
  IconButton,
  InputAdornment,
  MenuItem,
  Stack,
  TextField,
  Tooltip,
  Typography,
} from '@mui/material';
import PauseIcon from '@mui/icons-material/Pause';
import PlayArrowIcon from '@mui/icons-material/PlayArrow';
import SearchIcon from '@mui/icons-material/Search';
import VerticalAlignBottomIcon from '@mui/icons-material/VerticalAlignBottom';

import { EmptyState } from '@/components/common/StateViews';
import { SEVERITY_TONE, formatClock } from '@/components/runtime/runtimeMeta';
import { MONO_STACK } from '@/theme/theme';
import type { RuntimeEvent, Severity } from '@/types/runtime';

const SEVERITIES: (Severity | 'All')[] = ['All', 'Info', 'Warning', 'Error', 'Critical'];

export interface EventStreamProps {
  events: RuntimeEvent[];
  /** Connection state from the live socket, when the page supplies one. */
  status?: 'connecting' | 'live' | 'offline';
  height?: number;
  onSelectExecution?: (executionId: string) => void;
}

/**
 * Live event feed.
 *
 * Auto-scroll pins to the newest line but pauses the moment you scroll up, so
 * reading history is not fought by incoming events. Pausing freezes the view
 * without dropping anything — the buffer keeps filling underneath.
 */
export default function EventStream({
  events,
  status,
  height = 420,
  onSelectExecution,
}: EventStreamProps) {
  const [severity, setSeverity] = React.useState<Severity | 'All'>('All');
  const [query, setQuery] = React.useState('');
  const [paused, setPaused] = React.useState(false);
  const [pinned, setPinned] = React.useState(true);

  const scrollRef = React.useRef<HTMLDivElement>(null);
  // Snapshot taken when paused, so the list stops updating on screen.
  const frozen = React.useRef<RuntimeEvent[]>([]);

  const source = React.useMemo(() => {
    if (paused) return frozen.current;
    frozen.current = events;
    return events;
  }, [events, paused]);

  const visible = React.useMemo(() => {
    const keyword = query.trim().toLowerCase();
    return source.filter((e) => {
      if (severity !== 'All' && e.severity !== severity) return false;
      if (!keyword) return true;
      return (
        e.message.toLowerCase().includes(keyword) ||
        e.source.toLowerCase().includes(keyword) ||
        e.type.toLowerCase().includes(keyword)
      );
    });
  }, [source, severity, query]);

  React.useEffect(() => {
    if (!pinned || paused) return;
    const el = scrollRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [visible.length, pinned, paused]);

  const onScroll = () => {
    const el = scrollRef.current;
    if (!el) return;
    // Within 40px of the bottom counts as "following the tail".
    setPinned(el.scrollHeight - el.scrollTop - el.clientHeight < 40);
  };

  return (
    <Stack spacing={1.5} sx={{ height: '100%' }}>
      <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1.5} alignItems="center">
        <TextField
          size="small"
          fullWidth
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Filter events…"
          slotProps={{
            input: {
              startAdornment: (
                <InputAdornment position="start">
                  <SearchIcon sx={{ fontSize: 18, color: 'text.disabled' }} />
                </InputAdornment>
              ),
            },
          }}
        />
        <TextField
          select
          size="small"
          label="Severity"
          value={severity}
          onChange={(e) => setSeverity(e.target.value as Severity | 'All')}
          sx={{ minWidth: 130 }}
        >
          {SEVERITIES.map((s) => (
            <MenuItem key={s} value={s}>
              {s}
            </MenuItem>
          ))}
        </TextField>

        <Stack direction="row" spacing={0.5} alignItems="center" sx={{ flexShrink: 0 }}>
          {status && (
            <Chip
              size="small"
              color={
                status === 'live' ? 'success' : status === 'connecting' ? 'warning' : 'error'
              }
              variant="outlined"
              label={status === 'live' ? 'Live' : status === 'connecting' ? 'Connecting' : 'Offline'}
            />
          )}
          <Tooltip title={paused ? 'Resume feed' : 'Pause feed'}>
            <IconButton size="small" onClick={() => setPaused((p) => !p)}>
              {paused ? <PlayArrowIcon fontSize="small" /> : <PauseIcon fontSize="small" />}
            </IconButton>
          </Tooltip>
          <Tooltip title={pinned ? 'Following newest' : 'Jump to newest'}>
            <IconButton
              size="small"
              color={pinned ? 'primary' : 'default'}
              onClick={() => {
                setPinned(true);
                const el = scrollRef.current;
                if (el) el.scrollTop = el.scrollHeight;
              }}
            >
              <VerticalAlignBottomIcon fontSize="small" />
            </IconButton>
          </Tooltip>
        </Stack>
      </Stack>

      <Box
        ref={scrollRef}
        onScroll={onScroll}
        sx={(t) => ({
          flex: 1,
          height,
          overflowY: 'auto',
          border: 1,
          borderColor: t.vars.palette.divider,
          borderRadius: 2,
          bgcolor: t.vars.palette.agentic.surfaceHover,
          fontFamily: MONO_STACK,
          fontSize: '0.75rem',
        })}
      >
        {visible.length === 0 ? (
          <EmptyState
            dense
            title={query || severity !== 'All' ? 'No matching events' : 'No events yet'}
            description={
              query || severity !== 'All'
                ? 'Nothing in the buffer matches this filter.'
                : 'Events appear here as workflows and agents run.'
            }
          />
        ) : (
          visible.map((event) => (
            <Stack
              key={event.eventId}
              direction="row"
              spacing={1}
              alignItems="flex-start"
              onClick={() =>
                event.executionId && onSelectExecution?.(event.executionId)
              }
              sx={(t) => ({
                px: 1.5,
                py: 0.6,
                borderBottom: `1px solid ${t.vars.palette.divider}`,
                cursor: event.executionId && onSelectExecution ? 'pointer' : 'default',
                '&:hover': { bgcolor: t.vars.palette.action.hover },
              })}
            >
              <Box component="span" sx={{ color: 'text.disabled', flexShrink: 0 }}>
                {formatClock(event.timestamp)}
              </Box>
              <Chip
                size="small"
                variant="outlined"
                color={SEVERITY_TONE[event.severity]}
                label={event.severity}
                sx={{ height: 18, fontSize: '0.65rem', flexShrink: 0 }}
              />
              <Box
                component="span"
                sx={{ color: 'text.disabled', flexShrink: 0, minWidth: 68 }}
              >
                {event.source}
              </Box>
              <Typography
                variant="inherit"
                sx={{ flex: 1, minWidth: 0, wordBreak: 'break-word' }}
              >
                {event.message}
              </Typography>
            </Stack>
          ))
        )}
      </Box>

      <Typography variant="caption" sx={{ color: 'text.disabled' }}>
        {visible.length} of {source.length} event{source.length === 1 ? '' : 's'}
        {paused ? ' · feed paused' : ''}
      </Typography>
    </Stack>
  );
}
