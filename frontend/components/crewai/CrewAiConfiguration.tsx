'use client';

/**
 * CrewAI pillar — Configuration (Sprint 22).
 *
 * Surfaces the real sidecar probe (`crewai_engine.status()`, reused by
 * `/llm/engines` and `/crewai/engine/status`) rather than a static "connected"
 * flag — the interpreter path and version shown here are exactly what the
 * backend just executed `import crewai` against.
 */

import * as React from 'react';
import { Alert, Box, Card, CardContent, Chip, Stack, Typography } from '@mui/material';
import CheckCircleIcon from '@mui/icons-material/CheckCircle';
import SettingsIcon from '@mui/icons-material/Settings';
import WarningAmberIcon from '@mui/icons-material/WarningAmber';

import type { UseCrewAiResult } from '@/hooks/useCrewAi';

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

export default function CrewAiConfiguration({ crewAi }: { crewAi: UseCrewAiResult }) {
  const engine = crewAi.dashboard?.engine;
  const nativeEngine = crewAi.engines.find((e) => e.value === 'native');
  const crewaiEngine = crewAi.engines.find((e) => e.value === 'crewai');

  return (
    <Stack spacing={2.5}>
      <Card>
        <CardContent>
          <Stack direction="row" spacing={1} alignItems="center" sx={{ mb: 1.5 }}>
            <SettingsIcon color="primary" fontSize="small" />
            <Typography variant="h6" sx={{ fontWeight: 700 }}>
              CrewAI sidecar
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
              {engine?.detail || 'The .venv-crewai sidecar could not be probed. Crews assigned to the CrewAI engine will fail honestly until it is available.'}
            </Alert>
          )}

          <ConfigRow label="Version" value={engine?.version || '—'} />
          <ConfigRow label="Interpreter" value={<Box component="code" sx={{ fontSize: '0.75rem' }}>{engine?.interpreter || '—'}</Box>} />
          <ConfigRow label="Detail" value={engine?.detail || '—'} />
        </CardContent>
      </Card>

      <Card>
        <CardContent>
          <Typography variant="h6" sx={{ fontWeight: 700, mb: 1.5 }}>
            Execution engines
          </Typography>
          <Stack spacing={1.5}>
            {[nativeEngine, crewaiEngine].filter(Boolean).map((e) => (
              <Box key={e!.value} sx={(t) => ({ p: 1.5, borderRadius: 2, border: 1, borderColor: t.vars.palette.divider })}>
                <Stack direction="row" justifyContent="space-between" alignItems="center">
                  <Typography variant="body2" sx={{ fontWeight: 600 }}>
                    {e!.label}
                  </Typography>
                  <Chip size="small" label={e!.available ? 'Available' : 'Unavailable'} color={e!.available ? 'success' : 'default'} variant="outlined" />
                </Stack>
                <Typography variant="caption" sx={{ color: 'text.secondary' }}>
                  {e!.detail}
                </Typography>
                <Typography variant="caption" sx={{ color: 'text.disabled', display: 'block', mt: 0.5 }}>
                  {e!.supportsApprovalGates ? 'Supports mid-run approval gates' : 'Does not support mid-run approval gates'}
                </Typography>
              </Box>
            ))}
          </Stack>
        </CardContent>
      </Card>
    </Stack>
  );
}
