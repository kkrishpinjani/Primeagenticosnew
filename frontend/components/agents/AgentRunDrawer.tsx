'use client';

import * as React from 'react';
import {
  Box,
  Button,
  Chip,
  CircularProgress,
  Divider,
  Drawer,
  IconButton,
  LinearProgress,
  Stack,
  TextField,
  Typography,
} from '@mui/material';
import CloseIcon from '@mui/icons-material/Close';
import PlayArrowIcon from '@mui/icons-material/PlayArrow';
import { AnimatePresence, motion } from 'framer-motion';
import { useSnackbar } from 'notistack';

import { EmptyState } from '@/components/common/StateViews';
import { MONO_STACK } from '@/theme/theme';
import { agentApi } from '@/services/runtimeApi';
import type { Agent, AgentExecutionResult, AgentRun } from '@/types/agent';

// A suggestion has to be answerable from data the platform actually holds, and
// by *this* agent. Two ways that goes wrong:
//
//   * Offering "Use SQL." to an agent with no SQL Query tool. It answers by
//     describing how it would query the database and reports 0 tool calls,
//     which reads as a broken agent rather than a missing tool.
//   * Asking a policy-comparison question ("what is OUR standard cap, and does
//     X comply?"). Retrieval returns the right figure, but the model overrides
//     it with the textbook one — measured at 1 correct answer in 3. Every
//     prompt below was instead run three times and was correct three times.
//
// Keyed by role first, since the useful prompt depends on what the agent does,
// then by tool for any agent whose role is not listed.
const SUGGESTIONS_BY_ROLE: Record<string, string[]> = {
  'Data Steward': [
    'How many rows are in the agent_runs table? Use the SQL Query tool.',
    'ORDERS shows a 1.4% null rate on customer_id this week. Is that acceptable?',
    'What is the acceptable duplicate rate on primary keys?',
  ],
  'Procurement Analyst': [
    'A supplier wants Net 90. What are our standard payment terms?',
    "What do we know about Globex Corp's delivery performance?",
    'What is our benchmark for an annual price uplift?',
  ],
  'Legal Reviewer': [
    'What does clause 7.2 of the Acme agreement cap liability at?',
    'What notice period does the Contoso MSA require to terminate for convenience?',
    'Extract the obligations from clause 3 of the Contoso MSA.',
  ],
};

const SUGGESTIONS_BY_TOOL: Record<string, string[]> = {
  'SQL Query': [
    'How many rows are in the agent_runs table? Use the SQL Query tool.',
    'How many agents are registered? Use SQL.',
  ],
  Calculator: ['What is 17 * 3 + 5?'],
  'Vector Search': ['Search memory for our standard payment terms.'],
  'Web Browser': ['Fetch https://example.com and summarise it in one line.'],
  'Document Parser': ['What kinds of document can you parse?'],
  'Python Sandbox': ['Use Python to sum the numbers 1 to 100.'],
};

// Shown when neither the role nor any tool has a scripted prompt: still
// answerable, just without a tool call.
const GENERIC_SUGGESTIONS = ['Summarise what you do in one sentence.'];

function suggestionsFor(agent: Agent | null): string[] {
  if (!agent) return GENERIC_SUGGESTIONS;

  const byRole = SUGGESTIONS_BY_ROLE[agent.role];
  if (byRole?.length) return byRole;

  const byTool = agent.tools?.flatMap((t) => SUGGESTIONS_BY_TOOL[t.name] ?? []) ?? [];
  return byTool.length ? byTool.slice(0, 3) : GENERIC_SUGGESTIONS;
}

function TraceRow({ label, value }: { label: string; value: string }) {
  return (
    <Box>
      <Typography variant="caption" sx={{ color: 'text.disabled', display: 'block' }}>
        {label}
      </Typography>
      <Typography variant="body2" sx={{ fontWeight: 700, fontVariantNumeric: 'tabular-nums' }}>
        {value}
      </Typography>
    </Box>
  );
}

export default function AgentRunDrawer({
  agent,
  open,
  onClose,
  onRunComplete,
}: {
  agent: Agent | null;
  open: boolean;
  onClose: () => void;
  onRunComplete: () => void;
}) {
  const { enqueueSnackbar } = useSnackbar();
  const [input, setInput] = React.useState('');
  const [running, setRunning] = React.useState(false);
  const [result, setResult] = React.useState<AgentExecutionResult | null>(null);
  const [history, setHistory] = React.useState<AgentRun[]>([]);
  const suggestions = React.useMemo(() => suggestionsFor(agent), [agent]);

  React.useEffect(() => {
    if (!open || !agent) return;
    setInput('');
    setResult(null);
    agentApi.runs(agent.agentId).then(setHistory).catch(() => setHistory([]));
  }, [open, agent]);

  const run = async () => {
    if (!agent || !input.trim()) return;
    setRunning(true);
    setResult(null);
    try {
      const res = await agentApi.execute(agent.agentId, input.trim());
      setResult(res);
      enqueueSnackbar(
        res.success ? 'Run completed' : 'Run finished with errors',
        { variant: res.success ? 'success' : 'warning' },
      );
      onRunComplete();
      setHistory(await agentApi.runs(agent.agentId));
    } catch (err) {
      enqueueSnackbar(err instanceof Error ? err.message : 'Run failed', { variant: 'error' });
    } finally {
      setRunning(false);
    }
  };

  return (
    <Drawer
      anchor="right"
      open={open}
      onClose={onClose}
      slotProps={{ paper: { sx: { width: { xs: '100%', sm: 560 } } } }}
    >
      {agent && (
        <Stack sx={{ height: '100%' }}>
          <Stack
            direction="row"
            alignItems="center"
            justifyContent="space-between"
            sx={{ p: 2.5 }}
          >
            <Box sx={{ minWidth: 0 }}>
              <Typography variant="h6" noWrap>
                Run {agent.name}
              </Typography>
              <Typography variant="caption" sx={{ color: 'text.secondary' }}>
                {agent.llmModel} · {agent.toolCount} tools · temp {agent.temperature}
              </Typography>
            </Box>
            <IconButton onClick={onClose}>
              <CloseIcon />
            </IconButton>
          </Stack>

          <Divider />

          <Box sx={{ flex: 1, overflowY: 'auto', p: 2.5 }}>
            <TextField
              label="Task"
              fullWidth
              multiline
              rows={3}
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder="Describe what this agent should do…"
              disabled={running}
            />

            <Stack direction="row" spacing={0.75} flexWrap="wrap" useFlexGap sx={{ mt: 1.5 }}>
              {suggestions.map((s) => (
                <Chip
                  key={s}
                  size="small"
                  variant="outlined"
                  label={s.length > 42 ? `${s.slice(0, 42)}…` : s}
                  // The label is truncated to keep the row to two lines; the
                  // title carries the full prompt so it can still be read.
                  title={s}
                  onClick={() => setInput(s)}
                  disabled={running}
                  sx={{ cursor: 'pointer' }}
                />
              ))}
            </Stack>

            <Button
              fullWidth
              size="large"
              onClick={run}
              disabled={running || !input.trim()}
              startIcon={
                running ? <CircularProgress size={17} color="inherit" /> : <PlayArrowIcon />
              }
              sx={{ mt: 2 }}
            >
              {running ? 'Running…' : 'Execute'}
            </Button>

            {/* Each AnimatePresence child needs its own key — without one,
                framer-motion tracks both branches under the same "" key. */}
            <AnimatePresence>
              {running && (
                <Box
                  key="running"
                  component={motion.div}
                  initial={{ opacity: 0, height: 0 }}
                  animate={{ opacity: 1, height: 'auto' }}
                  exit={{ opacity: 0, height: 0 }}
                  sx={{ mt: 2.5 }}
                >
                  <LinearProgress />
                  <Typography
                    variant="caption"
                    sx={{ color: 'text.secondary', mt: 1, display: 'block' }}
                  >
                    Reasoning, selecting tools and synthesising the result…
                  </Typography>
                </Box>
              )}

              {result && (
                <Box
                  key="result"
                  component={motion.div}
                  initial={{ opacity: 0, y: 12 }}
                  animate={{ opacity: 1, y: 0 }}
                  sx={{ mt: 3 }}
                >
                  <Stack direction="row" spacing={3} sx={{ mb: 2 }}>
                    <TraceRow label="Duration" value={`${(result.durationMs / 1000).toFixed(2)}s`} />
                    <TraceRow label="Tool calls" value={String(result.toolCalls)} />
                    <TraceRow label="Tokens" value={result.tokensUsed.toLocaleString()} />
                    <TraceRow label="Result" value={result.success ? 'Success' : 'Failed'} />
                  </Stack>

                  {result.trace.length > 0 && (
                    <>
                      <Typography variant="subtitle2" sx={{ mb: 1 }}>
                        Tool trace
                      </Typography>
                      <Stack spacing={0.75} sx={{ mb: 2.5 }}>
                        {result.trace.map((t, i) => (
                          <Stack
                            key={`${t.tool}-${i}`}
                            component={motion.div}
                            initial={{ opacity: 0, x: -10 }}
                            animate={{ opacity: 1, x: 0 }}
                            transition={{ delay: i * 0.09 }}
                            direction="row"
                            alignItems="center"
                            spacing={1.25}
                            sx={(th) => ({
                              px: 1.5,
                              py: 1,
                              borderRadius: 2,
                              border: 1,
                              borderColor: th.vars.palette.divider,
                            })}
                          >
                            <Box
                              sx={(th) => ({
                                width: 7,
                                height: 7,
                                borderRadius: '50%',
                                bgcolor:
                                  t.status === 'ok'
                                    ? th.vars.palette.agentic.success
                                    : th.vars.palette.agentic.failed,
                              })}
                            />
                            <Typography variant="body2" sx={{ flex: 1, fontWeight: 550 }}>
                              {t.tool}
                            </Typography>
                            <Typography
                              variant="caption"
                              sx={{ color: 'text.disabled', fontVariantNumeric: 'tabular-nums' }}
                            >
                              {t.durationMs} ms
                            </Typography>
                          </Stack>
                        ))}
                      </Stack>
                    </>
                  )}

                  <Typography variant="subtitle2" sx={{ mb: 1 }}>
                    Output
                  </Typography>
                  <Box
                    sx={(th) => ({
                      p: 2,
                      borderRadius: 2,
                      border: 1,
                      borderColor: th.vars.palette.divider,
                      bgcolor: th.vars.palette.agentic.surfaceHover,
                      fontFamily: MONO_STACK,
                      fontSize: '0.75rem',
                      lineHeight: 1.7,
                      whiteSpace: 'pre-wrap',
                      overflowX: 'auto',
                    })}
                  >
                    {result.output}
                  </Box>
                </Box>
              )}
            </AnimatePresence>

            {!result && !running && (
              <Box sx={{ mt: 3 }}>
                <Typography variant="subtitle2" sx={{ mb: 1 }}>
                  Recent runs
                </Typography>
                {history.length === 0 ? (
                  <EmptyState
                    dense
                    title="No runs yet"
                    description="Execute this agent to see its history here."
                  />
                ) : (
                  <Stack spacing={1}>
                    {history.slice(0, 6).map((run) => (
                      <Stack
                        key={run.runId}
                        direction="row"
                        alignItems="center"
                        spacing={1.5}
                        sx={(th) => ({
                          px: 1.5,
                          py: 1.25,
                          borderRadius: 2,
                          border: 1,
                          borderColor: th.vars.palette.divider,
                        })}
                      >
                        <Box
                          sx={(th) => ({
                            width: 7,
                            height: 7,
                            borderRadius: '50%',
                            flexShrink: 0,
                            bgcolor: run.success
                              ? th.vars.palette.agentic.success
                              : th.vars.palette.agentic.failed,
                          })}
                        />
                        <Typography variant="body2" sx={{ flex: 1, minWidth: 0 }} noWrap>
                          {run.input}
                        </Typography>
                        <Typography
                          variant="caption"
                          sx={{ color: 'text.disabled', fontVariantNumeric: 'tabular-nums' }}
                        >
                          {(run.durationMs / 1000).toFixed(1)}s
                        </Typography>
                      </Stack>
                    ))}
                  </Stack>
                )}
              </Box>
            )}
          </Box>
        </Stack>
      )}
    </Drawer>
  );
}
