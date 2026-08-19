'use client';

import * as React from 'react';
import { CheckCircle, PlayArrow, Schedule, WarningAmber } from '@mui/icons-material';
import {
  Alert,
  Autocomplete,
  Box,
  Card,
  CardContent,
  Chip,
  Divider,
  Grid,
  LinearProgress,
  Paper,
  Skeleton,
  Stack,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableRow,
  TextField,
  Typography,
} from '@mui/material';

import { EmptyState } from '@/components/common/StateViews';
import { formatDuration, formatTimestamp } from '@/components/observability/observabilityMeta';
import type { ExecutionStep, Trace } from '@/types/observability';

interface ExecutionTimelineProps {
  traces: Trace[];
  timeline: ExecutionStep[];
  loading: boolean;
  onLoadTimeline: (traceId: string) => Promise<void>;
}

export default function ExecutionTimeline({
  traces,
  timeline,
  loading,
  onLoadTimeline,
}: ExecutionTimelineProps) {
  const [selected, setSelected] = React.useState<Trace | null>(null);

  const totalDuration = React.useMemo(
    () => timeline.reduce((total, step) => total + step.durationMs, 0),
    [timeline],
  );

  const longestStep = React.useMemo(
    () =>
      timeline.reduce<ExecutionStep | null>(
        (current, step) => (current && current.durationMs > step.durationMs ? current : step),
        null,
      ),
    [timeline],
  );

  return (
    <Stack spacing={3}>
      <Box>
        <Typography variant="h6">Execution Timeline</Typography>
        <Typography variant="body2" color="text.secondary">
          Waterfall view of every step a trace walked through, in order.
        </Typography>
      </Box>

      <Paper sx={{ p: 2.5 }}>
        <Autocomplete
          options={traces}
          value={selected}
          getOptionLabel={(t) => `${t.application} — ${t.traceId}`}
          isOptionEqualToValue={(a, b) => a.traceId === b.traceId}
          onChange={(_, value) => {
            setSelected(value);
            if (value) void onLoadTimeline(value.traceId);
          }}
          renderInput={(params) => (
            <TextField {...params} label="Trace" placeholder="Pick a trace to load its timeline…" />
          )}
        />
      </Paper>

      <Grid container spacing={2}>
        <Grid size={{ xs: 12, md: 4 }}>
          <Paper sx={{ p: 2.5 }}>
            <Typography variant="h4" sx={{ fontWeight: 750 }}>
              {timeline.length}
            </Typography>
            <Typography variant="body2" color="text.secondary">
              Execution steps
            </Typography>
          </Paper>
        </Grid>
        <Grid size={{ xs: 12, md: 4 }}>
          <Paper sx={{ p: 2.5 }}>
            <Typography variant="h4" sx={{ fontWeight: 750 }}>
              {formatDuration(totalDuration)}
            </Typography>
            <Typography variant="body2" color="text.secondary">
              Total duration
            </Typography>
          </Paper>
        </Grid>
        <Grid size={{ xs: 12, md: 4 }}>
          <Paper sx={{ p: 2.5 }}>
            <Typography variant="h4" sx={{ fontWeight: 750 }}>
              {formatDuration(longestStep?.durationMs ?? 0)}
            </Typography>
            <Typography variant="body2" color="text.secondary">
              Longest step
            </Typography>
          </Paper>
        </Grid>
      </Grid>

      <Card>
        <CardContent>
          <Typography variant="h6" sx={{ mb: 1.5 }}>
            Waterfall view
          </Typography>
          <Divider sx={{ mb: 1.5 }} />

          {loading ? (
            <Stack spacing={2}>
              {Array.from({ length: 3 }).map((_, i) => (
                <Skeleton key={i} variant="rounded" height={64} />
              ))}
            </Stack>
          ) : timeline.length === 0 ? (
            <EmptyState
              dense
              title="No timeline loaded"
              description="Pick a trace above to see its step-by-step execution."
            />
          ) : (
            <Stack spacing={2}>
              {timeline.map((step) => {
                const percent = totalDuration === 0 ? 0 : (step.durationMs / totalDuration) * 100;
                return (
                  <Paper key={step.stepId} variant="outlined" sx={{ p: 2 }}>
                    <Stack spacing={1}>
                      <Box display="flex" justifyContent="space-between" alignItems="flex-start" gap={2}>
                        <Box sx={{ minWidth: 0 }}>
                          <Typography variant="body2" fontWeight={700}>
                            {step.sequence}. {step.title}
                          </Typography>
                          {step.description && (
                            <Typography variant="caption" color="text.secondary">
                              {step.description}
                            </Typography>
                          )}
                        </Box>
                        <Chip
                          size="small"
                          icon={<Schedule sx={{ fontSize: 15 }} />}
                          label={formatDuration(step.durationMs)}
                        />
                      </Box>
                      <LinearProgress variant="determinate" value={Math.min(percent, 100)} />
                    </Stack>
                  </Paper>
                );
              })}
            </Stack>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardContent>
          <Typography variant="h6" sx={{ mb: 1.5 }}>
            Timeline details
          </Typography>
          <Divider sx={{ mb: 1.5 }} />
          {timeline.length === 0 ? (
            <EmptyState dense title="Nothing to show" description="Load a trace to see its step table." />
          ) : (
            <Table size="small">
              <TableHead>
                <TableRow>
                  <TableCell>Step</TableCell>
                  <TableCell>Started</TableCell>
                  <TableCell>Completed</TableCell>
                  <TableCell>Duration</TableCell>
                  <TableCell>Status</TableCell>
                </TableRow>
              </TableHead>
              <TableBody>
                {timeline.map((step) => (
                  <TableRow key={step.stepId}>
                    <TableCell>{step.title}</TableCell>
                    <TableCell>{step.startedAt ? formatTimestamp(step.startedAt) : '—'}</TableCell>
                    <TableCell>{step.completedAt ? formatTimestamp(step.completedAt) : '—'}</TableCell>
                    <TableCell>{formatDuration(step.durationMs)}</TableCell>
                    <TableCell>
                      {step.completedAt ? (
                        <Chip size="small" color="success" icon={<CheckCircle />} label="Completed" />
                      ) : (
                        <Chip size="small" color="warning" icon={<PlayArrow />} label="Running" />
                      )}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>

      {timeline.length > 0 && longestStep && (
        <Alert severity="warning" icon={<WarningAmber />}>
          Largest latency contribution: <strong>{longestStep.title}</strong> (
          {formatDuration(longestStep.durationMs)})
        </Alert>
      )}
    </Stack>
  );
}
