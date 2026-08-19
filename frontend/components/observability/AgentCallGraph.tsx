'use client';

import { AccountTree } from '@mui/icons-material';
import {
  Autocomplete,
  Box,
  Card,
  CardContent,
  Chip,
  Divider,
  Grid,
  List,
  ListItem,
  ListItemIcon,
  ListItemText,
  Paper,
  Skeleton,
  Stack,
  TextField,
  Typography,
} from '@mui/material';

import { EmptyState } from '@/components/common/StateViews';
import { formatDuration, SPAN_TYPE_ICON, TRACE_STATUS_TONE } from '@/components/observability/observabilityMeta';
import SpanGraph from '@/components/observability/SpanGraph';
import type { Span, SpanType, Trace } from '@/types/observability';

interface AgentCallGraphProps {
  traces: Trace[];
  spans: Span[];
  selectedTraceId: string | null;
  loading: boolean;
  onSelectTrace: (traceId: string) => Promise<void>;
}

function countOfType(spans: Span[], type: SpanType) {
  return spans.filter((s) => s.type === type).length;
}

export default function AgentCallGraph({
  traces,
  spans,
  selectedTraceId,
  loading,
  onSelectTrace,
}: AgentCallGraphProps) {
  const selectedTrace = traces.find((t) => t.traceId === selectedTraceId) ?? null;

  return (
    <Stack spacing={3}>
      <Box display="flex" justifyContent="space-between" alignItems="center" flexWrap="wrap" gap={1.5}>
        <Box>
          <Typography variant="h6">Agent Call Graph</Typography>
          <Typography variant="body2" color="text.secondary">
            How one trace's agents, tools, MCP servers and retrieval steps actually connected.
          </Typography>
        </Box>
        <Chip icon={<AccountTree />} label="Execution dependency graph" color="primary" />
      </Box>

      <Paper sx={{ p: 2.5 }}>
        <Autocomplete
          options={traces}
          value={selectedTrace}
          getOptionLabel={(t) => `${t.application} — ${t.traceId}`}
          isOptionEqualToValue={(a, b) => a.traceId === b.traceId}
          onChange={(_, value) => {
            if (value) void onSelectTrace(value.traceId);
          }}
          renderInput={(params) => (
            <TextField {...params} label="Trace" placeholder="Pick a trace to graph its execution…" />
          )}
        />
      </Paper>

      <Grid container spacing={2}>
        <Grid size={{ xs: 12, md: 3 }}>
          <Paper sx={{ p: 2.5 }}>
            <Typography variant="h4" sx={{ fontWeight: 750 }}>
              {traces.length}
            </Typography>
            <Typography variant="body2" color="text.secondary">
              Traces available
            </Typography>
          </Paper>
        </Grid>
        <Grid size={{ xs: 12, md: 3 }}>
          <Paper sx={{ p: 2.5 }}>
            <Typography variant="h4" sx={{ fontWeight: 750 }}>
              {countOfType(spans, 'Agent')}
            </Typography>
            <Typography variant="body2" color="text.secondary">
              Agent calls in trace
            </Typography>
          </Paper>
        </Grid>
        <Grid size={{ xs: 12, md: 3 }}>
          <Paper sx={{ p: 2.5 }}>
            <Typography variant="h4" sx={{ fontWeight: 750 }}>
              {countOfType(spans, 'Tool')}
            </Typography>
            <Typography variant="body2" color="text.secondary">
              Tool calls in trace
            </Typography>
          </Paper>
        </Grid>
        <Grid size={{ xs: 12, md: 3 }}>
          <Paper sx={{ p: 2.5 }}>
            <Typography variant="h4" sx={{ fontWeight: 750 }}>
              {countOfType(spans, 'MCP')}
            </Typography>
            <Typography variant="body2" color="text.secondary">
              MCP calls in trace
            </Typography>
          </Paper>
        </Grid>
      </Grid>

      <Card>
        <CardContent>
          <Typography variant="h6" sx={{ mb: 1.5 }}>
            Execution graph
          </Typography>
          <Divider sx={{ mb: 1.5 }} />

          {loading ? (
            <Skeleton variant="rounded" height={420} />
          ) : !selectedTraceId ? (
            <EmptyState dense title="No trace selected" description="Pick a trace above to visualise its call graph." />
          ) : spans.length === 0 ? (
            <EmptyState dense title="No spans recorded" description="This trace has no spans to graph." />
          ) : (
            <Stack spacing={1}>
              <Typography variant="caption" color="text.disabled" sx={{ fontFamily: 'monospace' }}>
                Trace {selectedTraceId} — drag to rearrange, scroll to zoom
              </Typography>
              <SpanGraph spans={spans} />
            </Stack>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardContent>
          <Typography variant="h6" sx={{ mb: 1.5 }}>
            Span inventory
          </Typography>
          <Divider sx={{ mb: 1.5 }} />
          {spans.length === 0 ? (
            <EmptyState dense title="Nothing to list" description="Select a trace to inventory its spans." />
          ) : (
            <List disablePadding>
              {spans.map((span) => {
                const Icon = SPAN_TYPE_ICON[span.type];
                return (
                  <ListItem key={span.spanId} divider>
                    <ListItemIcon sx={{ minWidth: 40 }}>
                      <Icon />
                    </ListItemIcon>
                    <ListItemText
                      primary={span.name}
                      secondary={`${span.type} · ${span.provider ?? 'N/A'} · ${formatDuration(span.durationMs)}`}
                    />
                    <Chip
                      size="small"
                      label={span.status}
                      color={TRACE_STATUS_TONE[span.status] === 'default' ? undefined : TRACE_STATUS_TONE[span.status]}
                    />
                  </ListItem>
                );
              })}
            </List>
          )}
        </CardContent>
      </Card>
    </Stack>
  );
}
