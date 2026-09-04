'use client';

/**
 * DSPy pillar — execution console (Sprint 23).
 *
 * Runs the selected program for real: input fields are generated from its
 * actual signature, the call goes UI → `/dspy/programs/:id/execute` →
 * `dspy_engine.py` → the `.venv-dspy` sidecar → a real `dspy` module → the
 * real Ollama LM, and the output/trace rendered here is exactly what came
 * back — no simulated typing effect standing in for a real call.
 */

import * as React from 'react';
import {
  Accordion,
  AccordionDetails,
  AccordionSummary,
  Alert,
  Box,
  Button,
  Card,
  Chip,
  CircularProgress,
  Divider,
  Grid,
  Stack,
  TextField,
  Typography,
} from '@mui/material';
import BoltIcon from '@mui/icons-material/Bolt';
import CheckCircleIcon from '@mui/icons-material/CheckCircle';
import ErrorOutlineIcon from '@mui/icons-material/ErrorOutline';
import ExpandMoreIcon from '@mui/icons-material/ExpandMore';
import PlayArrowIcon from '@mui/icons-material/PlayArrow';
import PsychologyAltIcon from '@mui/icons-material/PsychologyAlt';
import { AnimatePresence, motion } from 'framer-motion';
import { useSnackbar } from 'notistack';

import { EmptyState } from '@/components/common/StateViews';
import type { UseDspyResult } from '@/hooks/useDspy';

function AiActivityPulse({ label }: { label: string }) {
  return (
    <Stack direction="row" spacing={1.5} alignItems="center" sx={{ py: 3 }}>
      <Box sx={{ position: 'relative', width: 32, height: 32, display: 'grid', placeItems: 'center' }}>
        <Box component={motion.div} animate={{ scale: [1, 1.6, 1], opacity: [0.5, 0, 0.5] }} transition={{ duration: 1.4, repeat: Infinity, ease: 'easeInOut' }} sx={(t) => ({ position: 'absolute', inset: 0, borderRadius: '50%', bgcolor: t.vars.palette.primary.main })} />
        <PsychologyAltIcon color="primary" sx={{ fontSize: 20, zIndex: 1 }} />
      </Box>
      <Typography variant="body2" color="text.secondary">
        {label}
      </Typography>
    </Stack>
  );
}

export function TraceStep({ step, index }: { step: Record<string, unknown>; index: number }) {
  const type = String(step.type ?? 'step');
  if (type === 'reasoning') {
    return (
      <Alert severity="info" icon={<PsychologyAltIcon fontSize="small" />} sx={{ fontSize: 13 }}>
        <strong>Reasoning:</strong> {String(step.data)}
      </Alert>
    );
  }
  if (type === 'trajectory') {
    return (
      <Card variant="outlined" sx={{ p: 1.5 }}>
        <Typography variant="caption" sx={{ fontWeight: 700 }}>
          ReAct trajectory
        </Typography>
        <Box component="pre" sx={{ fontSize: 12, fontFamily: 'monospace', whiteSpace: 'pre-wrap', m: 0, mt: 0.5, color: 'text.secondary' }}>
          {JSON.stringify(step.data, null, 2)}
        </Box>
      </Card>
    );
  }
  const messages = (step.messages as { role: string; content: string }[] | undefined) ?? [];
  const response = step.response as string[] | undefined;
  return (
    <Accordion variant="outlined" disableGutters sx={{ '&:before': { display: 'none' } }}>
      <AccordionSummary expandIcon={<ExpandMoreIcon />}>
        <Stack direction="row" spacing={1} alignItems="center">
          <BoltIcon fontSize="small" color="primary" />
          <Typography variant="body2">LM call #{index + 1}</Typography>
          <Chip size="small" variant="outlined" label={String(step.model ?? '')} />
        </Stack>
      </AccordionSummary>
      <AccordionDetails>
        <Stack spacing={1}>
          {messages.map((m, i) => (
            <Box key={i}>
              <Typography variant="caption" sx={{ fontWeight: 700, textTransform: 'uppercase' }} color="text.secondary">
                {m.role}
              </Typography>
              <Box component="pre" sx={{ fontSize: 12, fontFamily: 'monospace', whiteSpace: 'pre-wrap', m: 0 }}>
                {m.content}
              </Box>
            </Box>
          ))}
          {response && (
            <Box>
              <Typography variant="caption" sx={{ fontWeight: 700 }} color="primary">
                RESPONSE
              </Typography>
              <Box component="pre" sx={{ fontSize: 12, fontFamily: 'monospace', whiteSpace: 'pre-wrap', m: 0 }}>
                {response.join('\n')}
              </Box>
            </Box>
          )}
        </Stack>
      </AccordionDetails>
    </Accordion>
  );
}

export default function DspyExecutionConsole({ dspy }: { dspy: UseDspyResult }) {
  const { enqueueSnackbar } = useSnackbar();
  const { selectedProgram, running, lastExecution, executeProgram } = dspy;
  const [inputs, setInputs] = React.useState<Record<string, string>>({});

  React.useEffect(() => {
    if (!selectedProgram) return;
    setInputs((current) => {
      const next: Record<string, string> = {};
      for (const field of selectedProgram.signature.inputFields) next[field.name] = current[field.name] ?? '';
      return next;
    });
  }, [selectedProgram?.programId]);

  if (!selectedProgram) {
    return <EmptyState icon={PlayArrowIcon} title="No program selected" description="Choose a program to test it against the real DSPy runtime." dense />;
  }

  const run = async () => {
    try {
      await executeProgram(selectedProgram.programId, inputs);
    } catch (err) {
      enqueueSnackbar(err instanceof Error ? err.message : 'Execution failed', { variant: 'error' });
    }
  };

  return (
    <Stack spacing={2.5}>
      <Grid container spacing={2.5}>
        <Grid size={{ xs: 12, md: 5 }}>
          <Stack spacing={1.5}>
            <Typography variant="subtitle2" sx={{ fontWeight: 700 }}>
              Inputs — {selectedProgram.name}
            </Typography>
            {selectedProgram.signature.inputFields.map((field) => (
              <TextField
                key={field.name}
                label={field.name}
                helperText={field.description}
                value={inputs[field.name] ?? ''}
                onChange={(e) => setInputs((cur) => ({ ...cur, [field.name]: e.target.value }))}
                fullWidth
                multiline
                minRows={field.type === 'str' ? 2 : 1}
              />
            ))}
            <Button variant="contained" startIcon={running ? <CircularProgress size={16} color="inherit" /> : <PlayArrowIcon />} onClick={run} disabled={running}>
              {running ? 'Running on DSPy…' : 'Execute'}
            </Button>
          </Stack>
        </Grid>

        <Grid size={{ xs: 12, md: 7 }}>
          <Card variant="outlined" sx={{ p: 2, height: '100%', minHeight: 200 }}>
            <AnimatePresence mode="wait">
              {running && (
                <motion.div key="running" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
                  <AiActivityPulse label={`${selectedProgram.moduleType} is calling ${selectedProgram.llmModel}…`} />
                </motion.div>
              )}
              {!running && lastExecution && (
                <motion.div key="result" initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.25 }}>
                  <Stack spacing={1.5}>
                    <Stack direction="row" spacing={1} alignItems="center">
                      <Chip size="small" icon={lastExecution.success ? <CheckCircleIcon sx={{ fontSize: 14 }} /> : <ErrorOutlineIcon sx={{ fontSize: 14 }} />} label={lastExecution.success ? 'Succeeded' : 'Failed'} color={lastExecution.success ? 'success' : 'error'} />
                      <Typography variant="caption" color="text.secondary">
                        {lastExecution.durationMs} ms · {lastExecution.tokensUsed} tokens
                      </Typography>
                    </Stack>

                    {lastExecution.error && <Alert severity="error">{lastExecution.error}</Alert>}

                    {Object.entries(lastExecution.output).map(([key, value]) => (
                      <Box key={key}>
                        <Typography variant="caption" sx={{ fontWeight: 700 }} color="primary">
                          {key.toUpperCase()}
                        </Typography>
                        <Typography variant="body2" sx={{ whiteSpace: 'pre-wrap' }}>
                          {String(value)}
                        </Typography>
                      </Box>
                    ))}

                    {lastExecution.trace.length > 0 && (
                      <>
                        <Divider />
                        <Typography variant="caption" sx={{ fontWeight: 700 }}>
                          Execution trace
                        </Typography>
                        <Stack spacing={1}>
                          {lastExecution.trace.map((step, i) => (
                            <TraceStep key={i} step={step} index={i} />
                          ))}
                        </Stack>
                      </>
                    )}
                  </Stack>
                </motion.div>
              )}
              {!running && !lastExecution && (
                <motion.div key="empty" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
                  <EmptyState icon={PsychologyAltIcon} title="No output yet" description="Fill in the inputs and execute to see a real DSPy result." dense />
                </motion.div>
              )}
            </AnimatePresence>
          </Card>
        </Grid>
      </Grid>
    </Stack>
  );
}
