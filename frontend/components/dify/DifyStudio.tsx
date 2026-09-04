'use client';

/**
 * Embedded Dify AI Application Studio — run console (Sprint 20).
 *
 * This is deliberately not a reimplementation of Dify's own prompt/workflow
 * canvas (authoring a Dify app happens in Dify itself, or via its Console
 * API in a later phase) — it is a real run console: chat-mode apps get a
 * live conversation against Dify's `/chat-messages`, completion/workflow
 * apps get a structured inputs form against `/completion-messages` /
 * `/workflows/run`. There is no temperature/max-tokens override here because
 * Dify's Service API does not accept one for a pre-built app — showing
 * controls that silently did nothing would be exactly the kind of fake
 * functionality this sprint must not ship.
 */

import * as React from 'react';
import {
  Alert,
  Avatar,
  Box,
  Button,
  Card,
  CardContent,
  Chip,
  Divider,
  Grid,
  IconButton,
  Paper,
  Skeleton,
  Stack,
  Tab,
  Tabs,
  TextField,
  Tooltip,
  Typography,
} from '@mui/material';
import AutoAwesomeIcon from '@mui/icons-material/AutoAwesome';
import CheckCircleIcon from '@mui/icons-material/CheckCircle';
import ContentCopyIcon from '@mui/icons-material/ContentCopy';
import DeleteOutlineIcon from '@mui/icons-material/DeleteOutline';
import ErrorOutlineIcon from '@mui/icons-material/ErrorOutline';
import HubIcon from '@mui/icons-material/Hub';
import PersonIcon from '@mui/icons-material/Person';
import PlayArrowIcon from '@mui/icons-material/PlayArrow';
import SendIcon from '@mui/icons-material/Send';
import StorageIcon from '@mui/icons-material/Storage';
import TokenIcon from '@mui/icons-material/Token';

import { EmptyState } from '@/components/common/StateViews';
import type { DifyApp, DifyInvocation, DifyInvokeRequest, DifyModel } from '@/types/dify';

interface DifyStudioProps {
  app: DifyApp | null;
  models: DifyModel[];
  invoking?: boolean;
  invocation: DifyInvocation | null;
  onInvoke: (appId: string, request: DifyInvokeRequest) => Promise<DifyInvocation>;
  onClearInvocation: () => void;
}

type StudioTab = 'run' | 'models' | 'runtime';

interface Turn {
  role: 'user' | 'assistant' | 'error';
  content: string;
  meta?: DifyInvocation;
}

const CHAT_MODES: DifyApp['mode'][] = ['chat', 'agent', 'advanced-chat'];

function formatNumber(value: number): string {
  return new Intl.NumberFormat('en-US', { notation: value >= 1000 ? 'compact' : 'standard', maximumFractionDigits: 1 }).format(value);
}

function formatDuration(ms: number): string {
  if (!ms) return '—';
  return ms < 1000 ? `${Math.round(ms)} ms` : `${(ms / 1000).toFixed(2)} s`;
}

function MetadataRow({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <Stack direction="row" justifyContent="space-between" sx={{ py: 0.5 }}>
      <Typography variant="body2" sx={{ color: 'text.secondary' }}>
        {label}
      </Typography>
      <Typography variant="body2" sx={{ fontWeight: 600, textAlign: 'right', maxWidth: '60%', wordBreak: 'break-word' }}>
        {value}
      </Typography>
    </Stack>
  );
}

export default function DifyStudio({ app, models, invoking = false, invocation, onInvoke, onClearInvocation }: DifyStudioProps) {
  const [tab, setTab] = React.useState<StudioTab>('run');
  const [message, setMessage] = React.useState('');
  const [inputsJson, setInputsJson] = React.useState('{}');
  const [inputsError, setInputsError] = React.useState<string | null>(null);
  const [conversationId, setConversationId] = React.useState<string | undefined>(undefined);
  const [turns, setTurns] = React.useState<Turn[]>([]);
  const transcriptRef = React.useRef<HTMLDivElement | null>(null);

  React.useEffect(() => {
    setTurns([]);
    setConversationId(undefined);
    setMessage('');
    setInputsJson('{}');
    setInputsError(null);
    onClearInvocation();
  }, [app?.appId]); // eslint-disable-line react-hooks/exhaustive-deps

  React.useEffect(() => {
    transcriptRef.current?.scrollTo({ top: transcriptRef.current.scrollHeight, behavior: 'smooth' });
  }, [turns]);

  if (!app) {
    return (
      <Card>
        <CardContent>
          <EmptyState icon={AutoAwesomeIcon} title="Select a Dify Application" description="Choose an application from the Applications tab to open it in Studio." />
        </CardContent>
      </Card>
    );
  }

  const isChat = CHAT_MODES.includes(app.mode);

  const runChat = async () => {
    const query = message.trim();
    if (!query) return;
    setTurns((current) => [...current, { role: 'user', content: query }]);
    setMessage('');
    try {
      const result = await onInvoke(app.appId, { input: {}, query, conversationId, source: 'ui' });
      if (result.conversationId) setConversationId(result.conversationId);
      setTurns((current) => [...current, { role: result.error ? 'error' : 'assistant', content: result.error || result.output || '(empty response)', meta: result }]);
      setTab('run');
    } catch (err) {
      setTurns((current) => [...current, { role: 'error', content: err instanceof Error ? err.message : 'Invocation failed.' }]);
    }
  };

  const runStructured = async () => {
    let inputs: Record<string, unknown>;
    try {
      inputs = inputsJson.trim() ? JSON.parse(inputsJson) : {};
      setInputsError(null);
    } catch {
      setInputsError('Inputs must be valid JSON.');
      return;
    }
    await onInvoke(app.appId, { input: inputs, source: 'ui' });
    setTab('runtime');
  };

  const copyOutput = async () => {
    if (!invocation) return;
    try {
      await navigator.clipboard.writeText(invocation.output || invocation.error || '');
    } catch {
      // Clipboard may be unavailable in restricted browser contexts.
    }
  };

  return (
    <Stack spacing={3}>
      <Card>
        <CardContent>
          <Stack direction={{ xs: 'column', md: 'row' }} justifyContent="space-between" spacing={2}>
            <Stack direction="row" spacing={1.5} alignItems="center">
              <Box sx={(t) => ({ width: 44, height: 44, borderRadius: 2, display: 'grid', placeItems: 'center', color: t.vars.palette.primary.main, bgcolor: `rgba(${t.vars.palette.primary.mainChannel} / 0.12)` })}>
                <AutoAwesomeIcon />
              </Box>
              <Box>
                <Stack direction="row" spacing={1} alignItems="center">
                  <Typography variant="h6" sx={{ fontWeight: 700 }}>
                    {app.name}
                  </Typography>
                  <Chip size="small" label={app.mode} />
                </Stack>
                <Typography variant="body2" sx={{ color: 'text.secondary' }}>
                  Dify Studio · Embedded in AgenticOS
                </Typography>
              </Box>
            </Stack>
            <Chip icon={<HubIcon />} label="Real Dify Runtime" color="success" variant="outlined" />
          </Stack>
        </CardContent>
      </Card>

      <Card>
        <Tabs value={tab} onChange={(_, v) => setTab(v)}>
          <Tab value="run" label="Run" icon={<PlayArrowIcon fontSize="small" />} iconPosition="start" />
          <Tab value="models" label="Models" icon={<StorageIcon fontSize="small" />} iconPosition="start" />
          <Tab value="runtime" label="Runtime Result" icon={<TokenIcon fontSize="small" />} iconPosition="start" />
        </Tabs>
        <Divider />
        <CardContent>
          {tab === 'run' &&
            (isChat ? (
              <Stack spacing={2}>
                <Box ref={transcriptRef} sx={{ maxHeight: 420, minHeight: 200, overflowY: 'auto', pr: 1 }}>
                  {turns.length === 0 ? (
                    <EmptyState icon={AutoAwesomeIcon} title="Start a conversation" description="Messages are sent to the real Dify chat API for this application." dense />
                  ) : (
                    <Stack spacing={1.5}>
                      {turns.map((turn, i) => (
                        <Stack key={i} direction="row" spacing={1.5} justifyContent={turn.role === 'user' ? 'flex-end' : 'flex-start'}>
                          {turn.role !== 'user' && (
                            <Avatar sx={{ width: 28, height: 28, bgcolor: turn.role === 'error' ? 'error.main' : 'primary.main' }}>
                              {turn.role === 'error' ? <ErrorOutlineIcon sx={{ fontSize: 16 }} /> : <AutoAwesomeIcon sx={{ fontSize: 16 }} />}
                            </Avatar>
                          )}
                          <Paper
                            variant="outlined"
                            sx={(t) => ({
                              p: 1.5,
                              maxWidth: '75%',
                              bgcolor: turn.role === 'user' ? `rgba(${t.vars.palette.primary.mainChannel} / 0.1)` : turn.role === 'error' ? `rgba(${t.vars.palette.error.mainChannel} / 0.08)` : 'transparent',
                            })}
                          >
                            <Typography variant="body2" sx={{ whiteSpace: 'pre-wrap' }}>
                              {turn.content}
                            </Typography>
                          </Paper>
                          {turn.role === 'user' && (
                            <Avatar sx={{ width: 28, height: 28 }}>
                              <PersonIcon sx={{ fontSize: 16 }} />
                            </Avatar>
                          )}
                        </Stack>
                      ))}
                      {invoking && (
                        <Stack direction="row" spacing={1.5}>
                          <Avatar sx={{ width: 28, height: 28, bgcolor: 'primary.main' }}>
                            <AutoAwesomeIcon sx={{ fontSize: 16 }} />
                          </Avatar>
                          <Typography variant="body2" sx={{ color: 'text.secondary', fontStyle: 'italic' }}>
                            Waiting on the Dify runtime…
                          </Typography>
                        </Stack>
                      )}
                    </Stack>
                  )}
                </Box>
                <Divider />
                <Stack direction="row" spacing={1}>
                  <TextField
                    fullWidth
                    size="small"
                    placeholder="Message this application…"
                    value={message}
                    onChange={(e) => setMessage(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' && !e.shiftKey) {
                        e.preventDefault();
                        void runChat();
                      }
                    }}
                    disabled={invoking}
                  />
                  <Button variant="contained" endIcon={<SendIcon />} disabled={invoking || !message.trim()} onClick={() => void runChat()}>
                    Send
                  </Button>
                  {turns.length > 0 && (
                    <Tooltip title="Clear conversation">
                      <IconButton
                        onClick={() => {
                          setTurns([]);
                          setConversationId(undefined);
                        }}
                      >
                        <DeleteOutlineIcon />
                      </IconButton>
                    </Tooltip>
                  )}
                </Stack>
                {conversationId && (
                  <Typography variant="caption" sx={{ color: 'text.disabled' }}>
                    Conversation: {conversationId}
                  </Typography>
                )}
              </Stack>
            ) : (
              <Stack spacing={2}>
                <Typography variant="body2" sx={{ color: 'text.secondary' }}>
                  {app.mode === 'workflow' ? 'This is a workflow application — provide its inputs as JSON and run it against the real Dify workflow API.' : 'Provide inputs as JSON and run this completion application.'}
                </Typography>
                <TextField
                  label="Inputs (JSON)"
                  multiline
                  minRows={6}
                  fullWidth
                  value={inputsJson}
                  onChange={(e) => setInputsJson(e.target.value)}
                  error={Boolean(inputsError)}
                  helperText={inputsError || 'Matches the input variables configured on this application in Dify.'}
                  sx={{ fontFamily: 'monospace' }}
                />
                <Button variant="contained" startIcon={<PlayArrowIcon />} disabled={invoking} onClick={() => void runStructured()} sx={{ alignSelf: 'flex-start' }}>
                  {invoking ? 'Running…' : 'Run Application'}
                </Button>
              </Stack>
            ))}

          {tab === 'models' && (
            <Stack spacing={2}>
              <Alert severity="info" variant="outlined">
                A Dify application's model is configured inside Dify itself and cannot be overridden per call through the Service API. This list is the platform's
                governed Model Registry, shown for reference when configuring this application in Dify.
              </Alert>
              {models.length === 0 ? (
                <EmptyState icon={StorageIcon} title="No models registered" description="Register models in LLMOps to see them here." dense />
              ) : (
                <Grid container spacing={1.5}>
                  {models.map((model) => (
                    <Grid key={model.modelId} size={{ xs: 12, sm: 6 }}>
                      <Card variant="outlined" sx={{ p: 1.5 }}>
                        <Typography sx={{ fontWeight: 600 }}>{model.name}</Typography>
                        <Typography variant="caption" sx={{ color: 'text.secondary' }}>
                          {model.provider || 'Unknown'} · {model.type}
                          {model.contextWindow ? ` · ${formatNumber(model.contextWindow)} ctx` : ''}
                        </Typography>
                      </Card>
                    </Grid>
                  ))}
                </Grid>
              )}
            </Stack>
          )}

          {tab === 'runtime' &&
            (invoking ? (
              <Skeleton variant="rounded" height={200} />
            ) : !invocation ? (
              <EmptyState icon={PlayArrowIcon} title="No runtime result yet" description="Run the application to inspect its response here." />
            ) : (
              <Stack spacing={2}>
                {invocation.error && <Alert severity="error">{invocation.error}</Alert>}
                <Stack direction="row" justifyContent="space-between" alignItems="center">
                  <Stack direction="row" spacing={1} alignItems="center">
                    {invocation.error ? <ErrorOutlineIcon color="error" /> : <CheckCircleIcon color="success" />}
                    <Typography variant="h6" sx={{ fontWeight: 700 }}>
                      Runtime Result
                    </Typography>
                  </Stack>
                  <Stack direction="row" spacing={1}>
                    <Chip size="small" label={formatDuration(invocation.durationMs)} />
                    <Chip size="small" icon={<TokenIcon sx={{ fontSize: 14 }} />} label={`${formatNumber(invocation.totalTokens)} tokens`} />
                  </Stack>
                </Stack>
                <Divider />
                <Box component="pre" sx={{ p: 2, m: 0, borderRadius: 1, bgcolor: 'action.hover', overflow: 'auto', whiteSpace: 'pre-wrap', wordBreak: 'break-word', fontFamily: 'monospace', fontSize: 13, minHeight: 120, maxHeight: 480 }}>
                  {invocation.output || invocation.error || '(empty response)'}
                </Box>
                <Stack direction="row" spacing={1}>
                  <Button variant="outlined" startIcon={<ContentCopyIcon />} onClick={() => void copyOutput()}>
                    Copy Result
                  </Button>
                  <Button variant="outlined" startIcon={<DeleteOutlineIcon />} onClick={onClearInvocation}>
                    Clear
                  </Button>
                </Stack>
                <Divider />
                <Typography sx={{ fontWeight: 700 }}>Execution Metadata</Typography>
                <MetadataRow label="Execution ID" value={invocation.executionId} />
                <MetadataRow label="Conversation" value={invocation.conversationId || '—'} />
                <MetadataRow label="Started" value={new Date(invocation.startedAt).toLocaleString()} />
                <MetadataRow label="Completed" value={invocation.completedAt ? new Date(invocation.completedAt).toLocaleString() : '—'} />
              </Stack>
            ))}
        </CardContent>
      </Card>
    </Stack>
  );
}
