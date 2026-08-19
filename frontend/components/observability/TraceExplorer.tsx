'use client';

import * as React from 'react';
import {
  CheckCircle,
  Download,
  ErrorOutline,
  Search,
  Visibility,
  WarningAmber,
} from '@mui/icons-material';
import {
  Alert,
  Box,
  Button,
  Card,
  CardContent,
  Chip,
  Divider,
  Grid,
  IconButton,
  InputAdornment,
  Paper,
  Skeleton,
  Stack,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableRow,
  TextField,
  Tooltip,
  Typography,
} from '@mui/material';

import { EmptyState } from '@/components/common/StateViews';
import { formatDuration, relativeTime, TRACE_STATUS_TONE } from '@/components/observability/observabilityMeta';
import { MONO_STACK } from '@/theme/theme';
import type { ObservabilityAlert, Span, Trace } from '@/types/observability';

interface TraceExplorerProps {
  traces: Trace[];
  spans: Span[];
  alerts: ObservabilityAlert[];
  selectedTraceId: string | null;
  inspecting: boolean;
  loading: boolean;
  onLoadTrace: (traceId: string) => Promise<void>;
}

export default function TraceExplorer({
  traces,
  spans,
  alerts,
  selectedTraceId,
  inspecting,
  loading,
  onLoadTrace,
}: TraceExplorerProps) {
  const [query, setQuery] = React.useState('');

  const filtered = React.useMemo(() => {
    const needle = query.trim().toLowerCase();
    if (!needle) return traces;
    return traces.filter(
      (trace) =>
        trace.traceId.toLowerCase().includes(needle) ||
        trace.application.toLowerCase().includes(needle) ||
        (trace.userId ?? '').toLowerCase().includes(needle),
    );
  }, [traces, query]);

  const exportTrace = () => {
    if (!selectedTraceId) return;
    const blob = new Blob(
      [JSON.stringify({ trace: traces.find((t) => t.traceId === selectedTraceId), spans }, null, 2)],
      { type: 'application/json' },
    );
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = `${selectedTraceId}.json`;
    anchor.click();
    URL.revokeObjectURL(url);
  };

  return (
    <Stack spacing={3}>
      <Box display="flex" justifyContent="space-between" alignItems="center" flexWrap="wrap" gap={1.5}>
        <Box>
          <Typography variant="h6">Trace Explorer</Typography>
          <Typography variant="body2" color="text.secondary">
            Every workflow run and standalone agent execution, as a distributed trace.
          </Typography>
        </Box>
        <Button startIcon={<Download />} disabled={!selectedTraceId} onClick={exportTrace}>
          Export selected
        </Button>
      </Box>

      <TextField
        fullWidth
        placeholder="Search by trace ID, application or user…"
        value={query}
        onChange={(e) => setQuery(e.target.value)}
        slotProps={{
          input: {
            startAdornment: (
              <InputAdornment position="start">
                <Search sx={{ fontSize: 19, color: 'text.disabled' }} />
              </InputAdornment>
            ),
          },
        }}
      />

      <Grid container spacing={2}>
        <Grid size={{ xs: 12, md: 4 }}>
          <Paper sx={{ p: 2.5 }}>
            <Typography variant="h4" sx={{ fontWeight: 750 }}>
              {filtered.length}
            </Typography>
            <Typography variant="body2" color="text.secondary">
              Visible traces
            </Typography>
          </Paper>
        </Grid>
        <Grid size={{ xs: 12, md: 4 }}>
          <Paper sx={{ p: 2.5 }}>
            <Typography variant="h4" sx={{ fontWeight: 750 }}>
              {spans.length}
            </Typography>
            <Typography variant="body2" color="text.secondary">
              Loaded spans {selectedTraceId ? `· ${selectedTraceId}` : ''}
            </Typography>
          </Paper>
        </Grid>
        <Grid size={{ xs: 12, md: 4 }}>
          <Paper sx={{ p: 2.5 }}>
            <Typography variant="h4" sx={{ fontWeight: 750 }}>
              {alerts.length}
            </Typography>
            <Typography variant="body2" color="text.secondary">
              Active alerts
            </Typography>
          </Paper>
        </Grid>
      </Grid>

      <Card>
        <CardContent>
          <Typography variant="h6" sx={{ mb: 1.5 }}>
            Traces
          </Typography>
          <Divider sx={{ mb: 1.5 }} />

          {loading ? (
            <Stack spacing={1}>
              {Array.from({ length: 4 }).map((_, i) => (
                <Skeleton key={i} variant="rounded" height={44} />
              ))}
            </Stack>
          ) : filtered.length === 0 ? (
            <EmptyState
              title="No traces yet"
              description="Run an agent or a workflow — every execution shows up here as a trace."
            />
          ) : (
            <Table size="small">
              <TableHead>
                <TableRow>
                  <TableCell>Trace</TableCell>
                  <TableCell>Application</TableCell>
                  <TableCell>Status</TableCell>
                  <TableCell>Latency</TableCell>
                  <TableCell>Tokens</TableCell>
                  <TableCell>Cost</TableCell>
                  <TableCell>Started</TableCell>
                  <TableCell align="right">Actions</TableCell>
                </TableRow>
              </TableHead>
              <TableBody>
                {filtered.map((trace) => (
                  <TableRow
                    key={trace.traceId}
                    hover
                    selected={trace.traceId === selectedTraceId}
                    sx={{ cursor: 'pointer' }}
                    onClick={() => void onLoadTrace(trace.traceId)}
                  >
                    <TableCell sx={{ fontFamily: MONO_STACK, fontSize: '0.75rem' }}>
                      {trace.traceId}
                    </TableCell>
                    <TableCell>
                      <Typography variant="body2" fontWeight={650} noWrap sx={{ maxWidth: 220 }}>
                        {trace.application}
                      </Typography>
                    </TableCell>
                    <TableCell>
                      <Chip
                        size="small"
                        label={trace.status}
                        color={TRACE_STATUS_TONE[trace.status] === 'default' ? undefined : TRACE_STATUS_TONE[trace.status]}
                      />
                    </TableCell>
                    <TableCell>{formatDuration(trace.durationMs)}</TableCell>
                    <TableCell>{trace.totalTokens.toLocaleString()}</TableCell>
                    <TableCell>${trace.totalCost.toFixed(4)}</TableCell>
                    <TableCell>
                      <Typography variant="caption" color="text.disabled">
                        {trace.startTime ? relativeTime(trace.startTime) : '—'}
                      </Typography>
                    </TableCell>
                    <TableCell align="right">
                      <Tooltip title="Inspect spans">
                        <IconButton
                          size="small"
                          onClick={(e) => {
                            e.stopPropagation();
                            void onLoadTrace(trace.traceId);
                          }}
                        >
                          <Visibility fontSize="small" />
                        </IconButton>
                      </Tooltip>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardContent>
          <Typography variant="h6" sx={{ mb: 1.5 }}>
            Span Explorer
          </Typography>
          <Divider sx={{ mb: 1.5 }} />

          {!selectedTraceId ? (
            <Alert severity="info">Select a trace above to inspect its spans.</Alert>
          ) : inspecting ? (
            <Stack spacing={1}>
              {Array.from({ length: 3 }).map((_, i) => (
                <Skeleton key={i} variant="rounded" height={40} />
              ))}
            </Stack>
          ) : spans.length === 0 ? (
            <EmptyState dense title="No spans recorded" description="This trace has no recorded spans." />
          ) : (
            <Table size="small">
              <TableHead>
                <TableRow>
                  <TableCell>Span</TableCell>
                  <TableCell>Type</TableCell>
                  <TableCell>Provider</TableCell>
                  <TableCell>Model</TableCell>
                  <TableCell>Status</TableCell>
                  <TableCell>Duration</TableCell>
                </TableRow>
              </TableHead>
              <TableBody>
                {spans.map((span) => (
                  <TableRow key={span.spanId}>
                    <TableCell>{span.name}</TableCell>
                    <TableCell>
                      <Chip size="small" variant="outlined" label={span.type} />
                    </TableCell>
                    <TableCell>{span.provider ?? '—'}</TableCell>
                    <TableCell>{span.model ?? '—'}</TableCell>
                    <TableCell>
                      <Chip
                        size="small"
                        label={span.status}
                        color={TRACE_STATUS_TONE[span.status] === 'default' ? undefined : TRACE_STATUS_TONE[span.status]}
                      />
                    </TableCell>
                    <TableCell>{formatDuration(span.durationMs)}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardContent>
          <Typography variant="h6" sx={{ mb: 1.5 }}>
            Alert Summary
          </Typography>
          <Divider sx={{ mb: 1.5 }} />
          {alerts.length === 0 ? (
            <EmptyState dense title="No active alerts" description="Nothing needs attention right now." />
          ) : (
            <Stack spacing={1.5}>
              {alerts.slice(0, 5).map((alert) => (
                <Alert
                  key={alert.alertId}
                  severity={
                    alert.severity === 'Critical' || alert.severity === 'Error'
                      ? 'error'
                      : alert.severity === 'Warning'
                        ? 'warning'
                        : 'info'
                  }
                  icon={
                    alert.severity === 'Critical' || alert.severity === 'Error' ? (
                      <ErrorOutline />
                    ) : alert.severity === 'Warning' ? (
                      <WarningAmber />
                    ) : (
                      <CheckCircle />
                    )
                  }
                >
                  <strong>{alert.title}</strong> — {alert.source}
                </Alert>
              ))}
            </Stack>
          )}
        </CardContent>
      </Card>
    </Stack>
  );
}
