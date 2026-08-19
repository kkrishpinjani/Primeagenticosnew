'use client';

import * as React from 'react';
import { AccessTime, Description, Download, History, Pause, Person, PlayArrow, Replay } from '@mui/icons-material';
import {
  Alert,
  Box,
  Button,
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
  Step,
  StepContent,
  StepLabel,
  Stepper,
  Typography,
} from '@mui/material';

import { EmptyState } from '@/components/common/StateViews';
import { formatDuration, formatTimestamp, relativeTime } from '@/components/observability/observabilityMeta';
import type { AuditRecord, ReplayBundle, ReplaySession } from '@/types/observability';

interface SessionReplayProps {
  sessions: ReplaySession[];
  auditRecords: AuditRecord[];
  activeReplay: ReplayBundle | null;
  replaying: boolean;
  loading: boolean;
  onReplay: (sessionId: string) => Promise<ReplayBundle | undefined>;
}

// How fast the cursor advances through the *real* recorded steps — this
// animates position through already-fetched history, it does not invent any.
const STEP_INTERVAL_MS = 1400;

const REPLAY_COVERAGE = [
  'Prompt & response history',
  'Agent decisions',
  'Tool calls',
  'RAG retrievals',
  'Execution timeline',
  'Audit trail',
];

export default function SessionReplay({
  sessions,
  auditRecords,
  activeReplay,
  replaying,
  loading,
  onReplay,
}: SessionReplayProps) {
  const [selectedId, setSelectedId] = React.useState<string | null>(null);
  const [playing, setPlaying] = React.useState(false);
  const [cursor, setCursor] = React.useState(0);

  const timeline = activeReplay?.timeline ?? [];

  React.useEffect(() => {
    setCursor(0);
    setPlaying(false);
  }, [activeReplay?.trace.traceId]);

  React.useEffect(() => {
    if (!playing || timeline.length === 0) return;
    if (cursor >= timeline.length - 1) {
      setPlaying(false);
      return;
    }
    const id = setTimeout(() => setCursor((c) => Math.min(c + 1, timeline.length - 1)), STEP_INTERVAL_MS);
    return () => clearTimeout(id);
  }, [playing, cursor, timeline.length]);

  async function startReplay(sessionId: string) {
    setSelectedId(sessionId);
    // Loading the bundle updates `activeReplay`, which the effect above
    // reacts to by resetting the cursor and pausing — so playback starts
    // paused at step one rather than racing that reset to `true`.
    await onReplay(sessionId);
  }

  const totalRequests = React.useMemo(
    () => sessions.reduce((sum, s) => sum + s.totalRequests, 0),
    [sessions],
  );

  const currentStep = timeline[cursor];
  const auditTrail = activeReplay?.auditTrail.length ? activeReplay.auditTrail : auditRecords;

  const exportReplay = () => {
    if (!activeReplay) return;
    const blob = new Blob([JSON.stringify(activeReplay, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = `${activeReplay.trace.traceId}-replay.json`;
    anchor.click();
    URL.revokeObjectURL(url);
  };

  return (
    <Stack spacing={3}>
      <Box display="flex" justifyContent="space-between" alignItems="center" flexWrap="wrap" gap={1.5}>
        <Box>
          <Typography variant="h6">Session Replay</Typography>
          <Typography variant="body2" color="text.secondary">
            Step through a real execution's prompts, decisions and audit trail.
          </Typography>
        </Box>
        <Button startIcon={<Download />} disabled={!activeReplay} onClick={exportReplay}>
          Export replay
        </Button>
      </Box>

      <Grid container spacing={2}>
        <Grid size={{ xs: 12, md: 4 }}>
          <Paper sx={{ p: 2.5 }}>
            <Typography variant="h4" sx={{ fontWeight: 750 }}>
              {sessions.length}
            </Typography>
            <Typography variant="body2" color="text.secondary">
              Recorded sessions
            </Typography>
          </Paper>
        </Grid>
        <Grid size={{ xs: 12, md: 4 }}>
          <Paper sx={{ p: 2.5 }}>
            <Typography variant="h4" sx={{ fontWeight: 750 }}>
              {auditRecords.length}
            </Typography>
            <Typography variant="body2" color="text.secondary">
              Audit events
            </Typography>
          </Paper>
        </Grid>
        <Grid size={{ xs: 12, md: 4 }}>
          <Paper sx={{ p: 2.5 }}>
            <Typography variant="h4" sx={{ fontWeight: 750 }}>
              {totalRequests}
            </Typography>
            <Typography variant="body2" color="text.secondary">
              Requests recorded
            </Typography>
          </Paper>
        </Grid>
      </Grid>

      <Card>
        <CardContent>
          <Typography variant="h6" sx={{ mb: 1.5 }}>
            Available sessions
          </Typography>
          <Divider sx={{ mb: 1.5 }} />
          {loading ? (
            <Skeleton variant="rounded" height={80} />
          ) : sessions.length === 0 ? (
            <EmptyState dense title="No sessions yet" description="Run an agent or workflow to record a replayable session." />
          ) : (
            <List disablePadding>
              {sessions.map((session) => (
                <ListItem
                  key={session.sessionId}
                  divider
                  secondaryAction={
                    <Button
                      variant={selectedId === session.sessionId ? 'contained' : 'outlined'}
                      size="small"
                      startIcon={<Replay />}
                      disabled={replaying}
                      onClick={() => void startReplay(session.sessionId)}
                    >
                      Replay
                    </Button>
                  }
                >
                  <ListItemIcon>
                    <History />
                  </ListItemIcon>
                  <ListItemText
                    primary={session.title}
                    secondary={`${session.totalRequests} request(s) · ${
                      session.startedAt ? relativeTime(session.startedAt) : '—'
                    }`}
                  />
                </ListItem>
              ))}
            </List>
          )}
        </CardContent>
      </Card>

      {selectedId && (
        <Card>
          <CardContent>
            <Typography variant="h6" sx={{ mb: 1.5 }}>
              Replay controls
            </Typography>
            <Divider sx={{ mb: 1.5 }} />

            {replaying && !activeReplay ? (
              <Skeleton variant="rounded" height={100} />
            ) : !activeReplay ? (
              <Alert severity="error">This session could not be replayed.</Alert>
            ) : (
              <Stack spacing={2.5}>
                <Stack direction="row" spacing={2}>
                  <Button
                    variant="contained"
                    startIcon={playing ? <Pause /> : <PlayArrow />}
                    disabled={timeline.length === 0}
                    onClick={() => setPlaying((p) => !p)}
                  >
                    {playing ? 'Pause' : 'Play'}
                  </Button>
                  <Button
                    startIcon={<Replay />}
                    disabled={timeline.length === 0}
                    onClick={() => {
                      setCursor(0);
                      setPlaying(false);
                    }}
                  >
                    Restart
                  </Button>
                </Stack>

                <Stack direction="row" spacing={1} flexWrap="wrap" useFlexGap alignItems="center">
                  <Chip label={activeReplay.trace.application} />
                  <Chip icon={<Person />} label={activeReplay.trace.userId ?? 'Anonymous'} />
                  <Chip
                    icon={<AccessTime />}
                    label={activeReplay.trace.startTime ? formatTimestamp(activeReplay.trace.startTime) : '—'}
                  />
                  {timeline.length > 0 && (
                    <Chip
                      color="primary"
                      variant="outlined"
                      label={`Step ${cursor + 1} of ${timeline.length}`}
                    />
                  )}
                </Stack>

                {currentStep && (
                  <Paper variant="outlined" sx={{ p: 2 }}>
                    <Typography variant="body2" fontWeight={700}>
                      {currentStep.sequence}. {currentStep.title}
                    </Typography>
                    {currentStep.description && (
                      <Typography variant="body2" color="text.secondary" sx={{ mt: 0.5 }}>
                        {currentStep.description}
                      </Typography>
                    )}
                    <Typography variant="caption" color="text.disabled">
                      {formatDuration(currentStep.durationMs)}
                    </Typography>
                  </Paper>
                )}
              </Stack>
            )}
          </CardContent>
        </Card>
      )}

      <Card>
        <CardContent>
          <Typography variant="h6" sx={{ mb: 1.5 }}>
            Audit timeline
          </Typography>
          <Divider sx={{ mb: 1.5 }} />
          {auditTrail.length === 0 ? (
            <EmptyState dense title="No audit records" description="Governance and safety actions will appear here." />
          ) : (
            <Stepper orientation="vertical">
              {auditTrail.slice(0, 20).map((record) => (
                <Step key={record.auditId} active completed>
                  <StepLabel icon={<Description sx={{ fontSize: 18 }} />}>{record.action}</StepLabel>
                  <StepContent>
                    <Typography variant="body2">Actor: {record.actor}</Typography>
                    <Typography variant="caption" color="text.secondary">
                      {formatTimestamp(record.timestamp)}
                    </Typography>
                  </StepContent>
                </Step>
              ))}
            </Stepper>
          )}
        </CardContent>
      </Card>

      <Paper sx={{ p: 2.5 }}>
        <Typography variant="h6" gutterBottom>
          Replay coverage
        </Typography>
        <Stack direction="row" spacing={1} flexWrap="wrap" useFlexGap>
          {REPLAY_COVERAGE.map((label) => (
            <Chip key={label} label={label} variant="outlined" />
          ))}
        </Stack>
      </Paper>
    </Stack>
  );
}
