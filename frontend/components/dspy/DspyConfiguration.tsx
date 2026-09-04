'use client';

/**
 * DSPy pillar — Configuration (Sprint 23).
 *
 * Surfaces the real sidecar probe (`dspy_engine.status()`, reused by
 * `/dspy/engine/status` and the dashboard) rather than a static "connected"
 * flag — the interpreter path and version shown here are exactly what the
 * backend just executed `import dspy` against, same precedent as
 * `CrewAiConfiguration.tsx`.
 */

import * as React from 'react';
import { Alert, Box, Card, CardContent, Chip, Stack, Typography } from '@mui/material';
import CheckCircleIcon from '@mui/icons-material/CheckCircle';
import SettingsIcon from '@mui/icons-material/Settings';
import WarningAmberIcon from '@mui/icons-material/WarningAmber';

import type { UseDspyResult } from '@/hooks/useDspy';

function ConfigRow({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <Stack direction="row" justifyContent="space-between" alignItems="center" sx={{ py: 1 }}>
      <Typography variant="body2" sx={{ color: 'text.secondary' }}>
        {label}
      </Typography>
      <Typography variant="body2" sx={{ fontWeight: 600, textAlign: 'right' }}>
        {value}
      </Typography>
    </Stack>
  );
}

const MODULE_NOTES: { module: string; note: string }[] = [
  { module: 'Predict', note: 'Single direct LM call against the signature.' },
  { module: 'ChainOfThought', note: 'Adds a reasoning field before the answer.' },
  { module: 'ReAct', note: 'Interleaves reasoning with tool calls (trajectory-based).' },
  { module: 'ProgramOfThought', note: 'Writes and executes code to derive the answer.' },
];

export default function DspyConfiguration({ dspy }: { dspy: UseDspyResult }) {
  const engine = dspy.dashboard?.engine;

  return (
    <Stack spacing={2.5}>
      <Card>
        <CardContent>
          <Stack direction="row" spacing={1} alignItems="center" sx={{ mb: 1.5 }}>
            <SettingsIcon color="primary" fontSize="small" />
            <Typography variant="h6" sx={{ fontWeight: 700 }}>
              DSPy sidecar
            </Typography>
            <Chip
              size="small"
              icon={engine?.available ? <CheckCircleIcon sx={{ fontSize: 14 }} /> : <WarningAmberIcon sx={{ fontSize: 14 }} />}
              label={engine?.available ? 'Available' : 'Unavailable'}
              color={engine?.available ? 'success' : 'warning'}
            />
          </Stack>

          {!engine?.available && (
            <Alert severity="warning" sx={{ mb: 2 }}>
              {engine?.detail || 'The .venv-dspy sidecar could not be probed. Programs will fail honestly until it is available.'}
            </Alert>
          )}

          <ConfigRow label="Version" value={engine?.version || '—'} />
          <ConfigRow
            label="Interpreter"
            value={
              <Box component="code" sx={{ fontSize: '0.75rem' }}>
                {engine?.interpreter || '—'}
              </Box>
            }
          />
          <ConfigRow label="Detail" value={engine?.detail || '—'} />
        </CardContent>
      </Card>

      <Card>
        <CardContent>
          <Typography variant="h6" sx={{ fontWeight: 700, mb: 1.5 }}>
            Supported modules
          </Typography>
          <Stack spacing={1.5}>
            {MODULE_NOTES.map((m) => (
              <Box key={m.module} sx={(t) => ({ p: 1.5, borderRadius: 2, border: 1, borderColor: t.vars.palette.divider })}>
                <Typography variant="body2" sx={{ fontWeight: 600 }}>
                  {m.module}
                </Typography>
                <Typography variant="caption" sx={{ color: 'text.secondary' }}>
                  {m.note}
                </Typography>
              </Box>
            ))}
          </Stack>
        </CardContent>
      </Card>

      <Card>
        <CardContent>
          <Typography variant="h6" sx={{ fontWeight: 700, mb: 1 }}>
            Language model
          </Typography>
          <Typography variant="body2" sx={{ color: 'text.secondary' }}>
            Every program runs against the platform&apos;s local Ollama instance via LiteLLM (<code>ollama_chat/&lt;model&gt;</code>) —
            the same runtime this platform uses for its native Agent/Crew engines. Each program picks its own model and
            temperature independently.
          </Typography>
        </CardContent>
      </Card>
    </Stack>
  );
}
