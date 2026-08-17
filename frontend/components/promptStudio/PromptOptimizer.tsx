'use client';

import * as React from 'react';
import { AutoFixHigh, CheckCircle, Psychology, Savings, Speed } from '@mui/icons-material';
import {
  Alert,
  Box,
  Button,
  Card,
  CardContent,
  CircularProgress,
  Divider,
  Grid,
  LinearProgress,
  MenuItem,
  Paper,
  Select,
  Stack,
  Typography,
} from '@mui/material';

import { EmptyState } from '@/components/common/StateViews';
import type { Prompt, PromptOptimization } from '@/types/promptStudio';

interface PromptOptimizerProps {
  prompts: Prompt[];
  onOptimize: (promptId: string) => Promise<PromptOptimization>;
}

export default function PromptOptimizer({ prompts, onOptimize }: PromptOptimizerProps) {
  const [selectedPrompt, setSelectedPrompt] = React.useState('');
  const [optimization, setOptimization] = React.useState<PromptOptimization | null>(null);
  const [loading, setLoading] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);

  async function optimize() {
    if (!selectedPrompt) return;
    setLoading(true);
    setError(null);
    try {
      const result = await onOptimize(selectedPrompt);
      setOptimization(result);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Optimization failed.');
    } finally {
      setLoading(false);
    }
  }

  const originalPrompt = prompts.find((p) => p.promptId === optimization?.promptId);

  return (
    <Card>
      <CardContent>
        <Stack spacing={3}>
          <Box display="flex" justifyContent="space-between" alignItems="center">
            <Typography variant="h6">AI Prompt Optimizer</Typography>
            <Button variant="contained" startIcon={<AutoFixHigh />} disabled={loading || !selectedPrompt} onClick={() => void optimize()}>
              Optimize Prompt
            </Button>
          </Box>

          <Divider />

          <Alert severity="info" variant="outlined">
            This sends the prompt to a real local Ollama model, asks it to rewrite the prompt for concision, and
            grades both versions with that model&apos;s own real tokenizer — the token counts and the rewritten text
            are genuine, not estimated.
          </Alert>

          {error && <Alert severity="error">{error}</Alert>}

          {prompts.length === 0 ? (
            <EmptyState title="No prompts to optimize" description="Create a prompt first in the editor above." dense />
          ) : (
            <Select fullWidth displayEmpty value={selectedPrompt} onChange={(event) => setSelectedPrompt(event.target.value)}>
              <MenuItem value="">Select Prompt</MenuItem>
              {prompts.map((prompt) => (
                <MenuItem key={prompt.promptId} value={prompt.promptId}>
                  {prompt.name}
                </MenuItem>
              ))}
            </Select>
          )}

          {loading && (
            <Box py={3} display="flex" justifyContent="center">
              <CircularProgress />
            </Box>
          )}

          {optimization && !loading && (
            <>
              <Grid container spacing={2}>
                <Grid size={{ xs: 12, md: 3 }}>
                  <Paper sx={{ p: 2 }}>
                    <Stack spacing={1}>
                      <Savings color={optimization.estimatedSavings >= 0 ? 'success' : 'error'} />
                      <Typography>Token Savings</Typography>
                      <Typography variant="h5">{optimization.estimatedSavings}%</Typography>
                    </Stack>
                  </Paper>
                </Grid>
                <Grid size={{ xs: 12, md: 3 }}>
                  <Paper sx={{ p: 2 }}>
                    <Stack spacing={1}>
                      <Speed color="warning" />
                      <Typography>Original Tokens</Typography>
                      <Typography variant="h5">{optimization.originalTokens}</Typography>
                    </Stack>
                  </Paper>
                </Grid>
                <Grid size={{ xs: 12, md: 3 }}>
                  <Paper sx={{ p: 2 }}>
                    <Stack spacing={1}>
                      <CheckCircle color="primary" />
                      <Typography>Optimized Tokens</Typography>
                      <Typography variant="h5">{optimization.optimizedTokens}</Typography>
                    </Stack>
                  </Paper>
                </Grid>
                <Grid size={{ xs: 12, md: 3 }}>
                  <Paper sx={{ p: 2 }}>
                    <Stack spacing={1}>
                      <Psychology color="secondary" />
                      <Typography>Quality Score</Typography>
                      <Typography variant="h5">{optimization.scoreAfter}</Typography>
                    </Stack>
                  </Paper>
                </Grid>
              </Grid>

              <Paper sx={{ p: 3 }}>
                <Stack spacing={2}>
                  <Typography>Prompt Quality Heuristic (concision/clarity, real but heuristic — not a semantic judgement)</Typography>
                  <Typography variant="body2">Before: {optimization.scoreBefore}</Typography>
                  <LinearProgress variant="determinate" value={optimization.scoreBefore} />
                  <Typography variant="body2">After: {optimization.scoreAfter}</Typography>
                  <LinearProgress variant="determinate" value={optimization.scoreAfter} color={optimization.scoreAfter >= optimization.scoreBefore ? 'success' : 'warning'} />
                </Stack>
              </Paper>

              <Alert severity={optimization.estimatedSavings >= 0 ? 'success' : 'warning'}>{optimization.recommendation}</Alert>

              <Grid container spacing={2}>
                <Grid size={{ xs: 12, md: 6 }}>
                  <Paper sx={{ p: 2 }}>
                    <Typography variant="subtitle2" gutterBottom>
                      Original ({originalPrompt?.name ?? optimization.promptId})
                    </Typography>
                    <Typography variant="body2" sx={{ whiteSpace: 'pre-wrap', fontFamily: 'monospace' }}>
                      {originalPrompt?.content}
                    </Typography>
                  </Paper>
                </Grid>
                <Grid size={{ xs: 12, md: 6 }}>
                  <Paper sx={{ p: 2 }}>
                    <Typography variant="subtitle2" gutterBottom>
                      Model&apos;s Rewrite
                    </Typography>
                    <Typography variant="body2" sx={{ whiteSpace: 'pre-wrap', fontFamily: 'monospace' }}>
                      {optimization.optimizedContent}
                    </Typography>
                  </Paper>
                </Grid>
              </Grid>
            </>
          )}
        </Stack>
      </CardContent>
    </Card>
  );
}
