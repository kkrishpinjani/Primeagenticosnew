'use client';

/**
 * One-click live demos: four showcase workflows running for real in n8n
 * (local Ollama model, no third-party keys). Fill in (or keep) the sample
 * inputs, click Run, and the actual workflow output is shown.
 */

import * as React from 'react';
import { Alert, Box, Button, Card, Chip, CircularProgress, Divider, Grid, LinearProgress, Stack, TextField, Typography } from '@mui/material';
import PlayArrowIcon from '@mui/icons-material/PlayArrow';
import SendIcon from '@mui/icons-material/Send';
import RestartAltIcon from '@mui/icons-material/RestartAlt';

import n8nService from '@/services/n8n';
import type { N8nDemo } from '@/types/n8n';

type Result = Record<string, any>;

function errorText(e: unknown): string {
  const err = e as { response?: { data?: { detail?: string } }; message?: string };
  return err?.response?.data?.detail ?? err?.message ?? 'Request failed';
}

function Block({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <Box sx={{ p: 1.5, borderRadius: 1.5, bgcolor: 'action.hover' }}>
      <Typography variant="caption" color="text.secondary" fontWeight={700}>{title}</Typography>
      <Typography variant="body2" sx={{ whiteSpace: 'pre-wrap', mt: 0.5 }}>{children}</Typography>
    </Box>
  );
}

function ResultView({ demo, result }: { demo: N8nDemo; result: Result }) {
  if (demo.kind === 'outreach') {
    return (
      <Stack spacing={1}>
        <Chip size="small" color="success" label={`Lead #${result.id} saved`} sx={{ alignSelf: 'flex-start' }} />
        <Block title="LinkedIn connection note">{result.connection_message}</Block>
        <Block title="Follow-up message">{result.follow_up_message}</Block>
      </Stack>
    );
  }
  if (demo.kind === 'qualifier') {
    const hot = result.tier === 'hot';
    return (
      <Stack spacing={1}>
        <Stack direction="row" spacing={1} alignItems="center">
          <Typography variant="h4" fontWeight={800}>{result.score}</Typography>
          <Typography color="text.secondary">/ 100</Typography>
          <Chip size="small" color={hot ? 'error' : result.tier === 'warm' ? 'warning' : 'default'} label={String(result.tier).toUpperCase()} />
        </Stack>
        <LinearProgress variant="determinate" value={Math.min(100, Number(result.score) || 0)} color={hot ? 'error' : 'primary'} />
        <Block title="Why">{(result.reasons ?? []).map((r: string) => `• ${r}`).join('\n')}</Block>
        <Block title={`Routed to: ${result.routed_to}`}>{`Next action: ${result.next_action}\nSLA: ${result.sla}`}</Block>
      </Stack>
    );
  }
  if (demo.kind === 'campaign') {
    return (
      <Stack spacing={1}>
        <Block title="Strategy (Director agent)">{`Angle: ${result.strategy?.angle}\nCTA: ${result.strategy?.cta}\nPain points:\n${(result.strategy?.pain_points ?? []).map((p: string) => `• ${p}`).join('\n')}`}</Block>
        {(result.emails ?? []).map((m: any) => (
          <Block key={m.day} title={`Day ${m.day} — ${m.subject}`}>{m.body}</Block>
        ))}
      </Stack>
    );
  }
  return <Block title="Response">{JSON.stringify(result, null, 2)}</Block>;
}

function ChatDemo({ demo, disabled }: { demo: N8nDemo; disabled: boolean }) {
  const [sessionId, setSessionId] = React.useState(() => `demo-${Date.now()}`);
  const [msg, setMsg] = React.useState(demo.fields[0]?.value ?? '');
  const [turns, setTurns] = React.useState<Array<{ role: 'user' | 'agent'; text: string }>>([]);
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState('');

  const send = async () => {
    const text = msg.trim();
    if (!text || busy) return;
    setBusy(true); setError(''); setMsg('');
    setTurns((t) => [...t, { role: 'user', text }]);
    try {
      const run = await n8nService.runDemo(demo.slug, { message: text }, sessionId);
      setTurns((t) => [...t, { role: 'agent', text: run.result.reply }]);
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Stack spacing={1.5}>
      <Box sx={{ minHeight: 120, maxHeight: 260, overflowY: 'auto', p: 1, borderRadius: 1.5, bgcolor: 'action.hover' }}>
        {turns.length === 0 && <Typography variant="body2" color="text.secondary">Send a message to start the conversation.</Typography>}
        {turns.map((t, i) => (
          <Box key={i} sx={{ display: 'flex', justifyContent: t.role === 'user' ? 'flex-end' : 'flex-start', my: 0.5 }}>
            <Box sx={{ px: 1.5, py: 0.75, borderRadius: 2, maxWidth: '85%', bgcolor: t.role === 'user' ? 'primary.main' : 'background.paper', color: t.role === 'user' ? 'primary.contrastText' : 'text.primary' }}>
              <Typography variant="body2" sx={{ whiteSpace: 'pre-wrap' }}>{t.text}</Typography>
            </Box>
          </Box>
        ))}
        {busy && <Typography variant="caption" color="text.secondary">Agent is typing…</Typography>}
      </Box>
      {error && <Alert severity="error">{error}</Alert>}
      <Stack direction="row" spacing={1}>
        <TextField size="small" fullWidth value={msg} onChange={(e) => setMsg(e.target.value)} placeholder="Type a message"
          onKeyDown={(e) => { if (e.key === 'Enter') void send(); }} disabled={disabled} />
        <Button variant="contained" onClick={() => void send()} disabled={disabled || busy || !msg.trim()} endIcon={busy ? <CircularProgress size={16} color="inherit" /> : <SendIcon />}>Send</Button>
        <Button onClick={() => { setTurns([]); setSessionId(`demo-${Date.now()}`); }} startIcon={<RestartAltIcon />}>New chat</Button>
      </Stack>
    </Stack>
  );
}

function DemoCard({ demo, connected }: { demo: N8nDemo; connected: boolean }) {
  const [values, setValues] = React.useState<Record<string, string>>(() => Object.fromEntries(demo.fields.map((f) => [f.key, f.value])));
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState('');
  const [result, setResult] = React.useState<Result | null>(null);
  const [ms, setMs] = React.useState(0);

  const run = async () => {
    setBusy(true); setError(''); setResult(null);
    try {
      const r = await n8nService.runDemo(demo.slug, values);
      setResult(r.result); setMs(r.durationMs);
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Card sx={{ p: 2.5, height: '100%' }}>
      <Stack spacing={1.5}>
        <Box>
          <Typography variant="h6" fontWeight={700}>{demo.title}</Typography>
          <Typography variant="body2" color="text.secondary">{demo.description}</Typography>
        </Box>
        <Divider />
        {demo.kind === 'chat' ? (
          <ChatDemo demo={demo} disabled={!connected} />
        ) : (
          <>
            {demo.fields.map((f) => (
              <TextField key={f.key} size="small" label={f.label} value={values[f.key] ?? ''} multiline={f.multiline} minRows={f.multiline ? 2 : undefined}
                onChange={(e) => setValues((v) => ({ ...v, [f.key]: e.target.value }))} disabled={busy} />
            ))}
            <Button variant="contained" size="large" onClick={() => void run()} disabled={!connected || busy}
              startIcon={busy ? <CircularProgress size={18} color="inherit" /> : <PlayArrowIcon />}>
              {busy ? 'Running workflow…' : 'Run workflow'}
            </Button>
            {busy && <Typography variant="caption" color="text.secondary">The AI model is working — this can take up to a minute.</Typography>}
            {error && <Alert severity="error">{error}</Alert>}
            {result && (
              <>
                <Chip size="small" color="success" variant="outlined" label={`Completed in ${(ms / 1000).toFixed(1)}s`} sx={{ alignSelf: 'flex-start' }} />
                <ResultView demo={demo} result={result} />
              </>
            )}
          </>
        )}
      </Stack>
    </Card>
  );
}

export default function N8nDemos({ connected }: { connected: boolean }) {
  const [demos, setDemos] = React.useState<N8nDemo[]>([]);
  const [error, setError] = React.useState('');

  React.useEffect(() => {
    n8nService.demos().then(setDemos).catch((e: unknown) => setError(errorText(e)));
  }, []);

  return (
    <Stack spacing={2}>
      {!connected && <Alert severity="warning">n8n is not connected — connect it first to run the demos.</Alert>}
      {error && <Alert severity="error">{error}</Alert>}
      <Grid container spacing={2}>
        {demos.map((d) => (
          <Grid key={d.slug} size={{ xs: 12, lg: 6 }}>
            <DemoCard demo={d} connected={connected} />
          </Grid>
        ))}
      </Grid>
    </Stack>
  );
}
