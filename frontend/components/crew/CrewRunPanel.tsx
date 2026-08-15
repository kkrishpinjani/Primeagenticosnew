'use client';

import * as React from 'react';
import {
  Alert,
  Box,
  Button,
  Chip,
  CircularProgress,
  Divider,
  LinearProgress,
  Stack,
  TextField,
  Typography,
} from '@mui/material';
import PlayArrowIcon from '@mui/icons-material/PlayArrow';
import { AnimatePresence, motion } from 'framer-motion';

import { MONO_STACK } from '@/theme/theme';
import type { Crew, CrewExecutionResult } from '@/types/agent';

/** Ticks once a second while a run is in flight. */
function useElapsed(active: boolean): number {
  const [seconds, setSeconds] = React.useState(0);

  React.useEffect(() => {
    if (!active) {
      setSeconds(0);
      return;
    }
    const started = Date.now();
    const id = setInterval(() => setSeconds(Math.floor((Date.now() - started) / 1000)), 1000);
    return () => clearInterval(id);
  }, [active]);

  return seconds;
}

const mmss = (s: number) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;

// A crew brief is not an agent prompt: every member receives it, so it has to
// give each of them something to do. These are written against the reference
// data actually in memory (the Contoso MSA, the Globex delivery history, the
// Net 30 and 125% liability positions) so the members quote real figures
// instead of inventing plausible ones.
//
// Keyed by the member agents present, not by crew name: a crew can be renamed
// or rebuilt from the same agents and the briefs stay relevant. `role` on a
// crew member is the role *within the crew* ("Lead Reviewer"), which the
// operator picks freely, so it is not a stable key.
const BRIEFS_BY_MEMBER: Record<string, string[]> = {
  'Contract Analyst': [
    'Review the Contoso master services agreement. Extract the payment and termination obligations, and flag any clause that deviates from our standard positions.',
    'Assess the Acme agreement for commercial risk. Summarise the liability position and any term that needs escalation.',
  ],
  'Procurement Negotiator': [
    'Globex has asked for a three-year commitment with a minimum order value. Assess the request against their delivery history and draft our position.',
    'A supplier is proposing Net 90 payment terms and an 8% annual uplift. Evaluate it against our benchmarks and draft a counter-offer.',
  ],
  'Data Quality Sentinel': [
    'Profile the ORDERS table against our data quality standards and report any threshold that has been breached.',
  ],
};

const GENERIC_BRIEFS = [
  'Review the Contoso master services agreement and report the key obligations and risks.',
];

function briefsFor(crew: Crew): string[] {
  // Deduplicated: the same agent appearing twice should not double the list.
  const seen = new Set<string>();
  const briefs: string[] = [];
  for (const member of crew.members) {
    for (const brief of BRIEFS_BY_MEMBER[member.name] ?? []) {
      if (!seen.has(brief)) {
        seen.add(brief);
        briefs.push(brief);
      }
    }
  }
  return briefs.length ? briefs.slice(0, 3) : GENERIC_BRIEFS;
}

export default function CrewRunPanel({
  crew,
  running,
  result,
  onRun,
}: {
  crew: Crew;
  running: boolean;
  result: CrewExecutionResult | null;
  onRun: (brief: string) => void;
}) {
  const [brief, setBrief] = React.useState('');
  const elapsed = useElapsed(running);
  const briefs = React.useMemo(() => briefsFor(crew), [crew]);

  // A local model has nothing to work with from a one-word brief, and on the
  // CrewAI engine that still costs several minutes of inference.
  const thinBrief = brief.trim().length > 0 && brief.trim().split(/\s+/).length < 4;

  // Rough expectation so a long run does not read as a hang.
  const estimate =
    crew.engine === 'crewai'
      ? crew.executionOrder === 'hierarchical'
        ? crew.members.length * 90
        : crew.members.length * 35
      : crew.members.length * 12;

  return (
    <Stack spacing={2}>
      <TextField
        label="Brief"
        fullWidth
        multiline
        rows={2}
        value={brief}
        onChange={(e) => setBrief(e.target.value)}
        placeholder={`What should ${crew.name} accomplish?`}
        disabled={running}
      />

      <Stack direction="row" spacing={0.75} flexWrap="wrap" useFlexGap sx={{ mt: -1 }}>
        {briefs.map((b) => (
          <Chip
            key={b}
            size="small"
            variant="outlined"
            label={b.length > 46 ? `${b.slice(0, 46)}…` : b}
            // The label is truncated to keep the row short; the title carries
            // the whole brief so it can still be read before running.
            title={b}
            onClick={() => setBrief(b)}
            disabled={running}
            sx={{ cursor: 'pointer' }}
          />
        ))}
      </Stack>

      <Button
        onClick={() => onRun(brief.trim() || 'Execute the assigned objective.')}
        disabled={running || crew.members.length === 0}
        startIcon={running ? <CircularProgress size={16} color="inherit" /> : <PlayArrowIcon />}
      >
        {running ? `Running ${crew.members.length} agents…` : 'Execute crew'}
      </Button>

      {crew.members.length === 0 && (
        <Alert severity="warning">Add at least one member before running this crew.</Alert>
      )}

      {thinBrief && !running && (
        <Alert severity="info" sx={{ py: 0.25 }}>
          A very short brief gives the agents nothing to reason about — they will pad or
          ask for input. Describe the task in a sentence for a useful result.
        </Alert>
      )}

      {/* Keys are required per AnimatePresence child; unkeyed branches both
          register as "" and collide. */}
      <AnimatePresence>
        {running && (
          <Box
            key="running"
            component={motion.div}
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
          >
            <LinearProgress />
            <Typography variant="caption" sx={{ color: 'text.secondary', mt: 1, display: 'block' }}>
              Dispatching in {crew.executionOrder} mode…
            </Typography>
          </Box>
        )}

        {result && !running && (
          <Box
            key="result"
            component={motion.div}
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
          >
            <Alert severity={result.success ? 'success' : 'warning'} sx={{ mb: 2 }}>
              {result.summary}
            </Alert>

            <Typography variant="subtitle2" sx={{ mb: 1.25 }}>
              Step results
            </Typography>

            <Stack spacing={1.25}>
              {result.steps.map((step, i) => (
                <Box
                  key={`${step.agentId}-${i}`}
                  component={motion.div}
                  initial={{ opacity: 0, x: -12 }}
                  animate={{ opacity: 1, x: 0 }}
                  transition={{ delay: i * 0.12 }}
                  sx={(t) => ({
                    borderRadius: 2.5,
                    border: 1,
                    borderColor: t.vars.palette.divider,
                    overflow: 'hidden',
                  })}
                >
                  <Stack
                    direction="row"
                    alignItems="center"
                    spacing={1.25}
                    sx={(t) => ({ px: 1.75, py: 1.25, bgcolor: t.vars.palette.agentic.surfaceHover })}
                  >
                    <Chip size="small" label={i + 1} color="primary" sx={{ fontWeight: 700 }} />
                    <Box sx={{ flex: 1, minWidth: 0 }}>
                      <Typography variant="body2" sx={{ fontWeight: 650 }} noWrap>
                        {step.agentName}
                      </Typography>
                      <Typography variant="caption" sx={{ color: 'text.disabled' }}>
                        {step.role}
                      </Typography>
                    </Box>
                    {/* CrewAI owns its own loop and does not report a per-task
                        tool count, so showing "0 tools" would be a lie. */}
                    {step.toolCalls > 0 && (
                      <Chip size="small" variant="outlined" label={`${step.toolCalls} tools`} />
                    )}
                    <Typography
                      variant="caption"
                      sx={{ color: 'text.secondary', fontVariantNumeric: 'tabular-nums' }}
                    >
                      {step.durationMs == null
                        ? '—'
                        : `${(step.durationMs / 1000).toFixed(2)}s`}
                    </Typography>
                    <Box
                      sx={(t) => ({
                        width: 8,
                        height: 8,
                        borderRadius: '50%',
                        bgcolor: step.success
                          ? t.vars.palette.agentic.success
                          : t.vars.palette.agentic.failed,
                      })}
                    />
                  </Stack>

                  <Divider />

                  <Box
                    sx={{
                      px: 1.75,
                      py: 1.5,
                      fontFamily: MONO_STACK,
                      fontSize: '0.6875rem',
                      lineHeight: 1.7,
                      whiteSpace: 'pre-wrap',
                      maxHeight: 190,
                      overflowY: 'auto',
                    }}
                  >
                    {step.output}
                  </Box>
                </Box>
              ))}
            </Stack>
          </Box>
        )}
      </AnimatePresence>
    </Stack>
  );
}
