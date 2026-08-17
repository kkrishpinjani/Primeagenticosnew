'use client';

import * as React from 'react';
import { ContentCopy, PlayArrow, Science } from '@mui/icons-material';
import {
  Alert,
  Button,
  Card,
  CardContent,
  Chip,
  Divider,
  FormControl,
  Grid,
  InputLabel,
  MenuItem,
  Select,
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
import llmOpsService from '@/services/llmops';
import type { AIModel } from '@/types/llmops';
import type { Prompt, PromptExecution, PromptTest } from '@/types/promptStudio';

interface PromptPlaygroundProps {
  prompts: Prompt[];
  executions: PromptExecution[];
  tests: PromptTest[];
  onExecute: (execution: Partial<PromptExecution>) => Promise<void>;
  onRunTest: (test: Partial<PromptTest>) => Promise<void>;
}

export default function PromptPlayground({ prompts, executions, tests, onExecute, onRunTest }: PromptPlaygroundProps) {
  const [models, setModels] = React.useState<AIModel[]>([]);
  const [modelId, setModelId] = React.useState('');
  const [promptId, setPromptId] = React.useState('');
  const [input, setInput] = React.useState('');
  const [expectedOutput, setExpectedOutput] = React.useState('');
  const [busy, setBusy] = React.useState(false);
  const [testBusy, setTestBusy] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);

  React.useEffect(() => {
    llmOpsService.models().then(setModels).catch(() => setModels([]));
  }, []);

  React.useEffect(() => {
    if (!modelId && models.length > 0) setModelId(models[0].modelId);
  }, [models, modelId]);

  React.useEffect(() => {
    if (!promptId && prompts.length > 0) setPromptId(prompts[0].promptId);
  }, [prompts, promptId]);

  async function runExecute() {
    setError(null);
    setBusy(true);
    try {
      // `onExecute` awaits the hook's refresh internally, so by the time this
      // resolves the parent has already re-rendered this component with the
      // new row at the front of `executions` — read from props, not a local
      // snapshot, so there's no stale-closure race.
      await onExecute({ promptId, modelId, input });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Execution failed.');
    } finally {
      setBusy(false);
    }
  }

  async function runTest() {
    setError(null);
    setTestBusy(true);
    try {
      await onRunTest({ promptId, modelId, expectedOutput });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Test failed.');
    } finally {
      setTestBusy(false);
    }
  }

  const selectedPrompt = prompts.find((p) => p.promptId === promptId);
  const recentTests = tests.filter((t) => t.promptId === promptId).slice(0, 5);
  // Executions arrive newest-first from the backend, so the front of the
  // list is always "the last thing that happened" — read live from props,
  // not a locally cached snapshot.
  const latestExecution = executions[0];

  return (
    <Card>
      <CardContent>
        <Stack spacing={3}>
          <Typography variant="h6">Prompt Playground</Typography>
          <Divider />

          {error && <Alert severity="error">{error}</Alert>}

          <Alert severity="info" variant="outlined">
            Execution and testing call the model&apos;s real local Ollama endpoint — only models marked
            &quot;local&quot; below are reachable. Cost is genuinely $0 for local inference.
          </Alert>

          <Grid container spacing={2}>
            <Grid size={{ xs: 12, md: 4 }}>
              <FormControl fullWidth>
                <InputLabel>Model</InputLabel>
                <Select value={modelId} label="Model" onChange={(e) => setModelId(e.target.value)}>
                  {models.map((model) => (
                    <MenuItem key={model.modelId} value={model.modelId}>
                      {model.name} {model.owner === 'local-ollama' ? '(local)' : '(not locally reachable)'}
                    </MenuItem>
                  ))}
                </Select>
              </FormControl>
            </Grid>
            <Grid size={{ xs: 12, md: 8 }}>
              <FormControl fullWidth>
                <InputLabel>Prompt</InputLabel>
                <Select value={promptId} label="Prompt" onChange={(e) => setPromptId(e.target.value)}>
                  {prompts.map((prompt) => (
                    <MenuItem key={prompt.promptId} value={prompt.promptId}>
                      {prompt.name}
                    </MenuItem>
                  ))}
                </Select>
              </FormControl>
            </Grid>
          </Grid>

          {selectedPrompt && (
            <TextField
              label="Prompt content (from editor)"
              fullWidth
              multiline
              rows={4}
              value={selectedPrompt.content}
              slotProps={{ input: { readOnly: true } }}
            />
          )}

          <TextField
            label="Input (appended after the prompt)"
            multiline
            rows={4}
            fullWidth
            value={input}
            onChange={(e) => setInput(e.target.value)}
          />

          <Stack direction="row" spacing={2} flexWrap="wrap">
            <Button variant="contained" startIcon={<PlayArrow />} disabled={busy || !modelId || !promptId} onClick={() => void runExecute()}>
              Execute
            </Button>
            <Button startIcon={<Science />} disabled={testBusy || !modelId || !promptId} onClick={() => void runTest()}>
              Run Test
            </Button>
            <Button
              startIcon={<ContentCopy />}
              disabled={!latestExecution?.output}
              onClick={() => void navigator.clipboard.writeText(latestExecution?.output ?? '')}
            >
              Copy Output
            </Button>
          </Stack>

          <TextField label="Test Expected Output (optional)" fullWidth value={expectedOutput} onChange={(e) => setExpectedOutput(e.target.value)} />

          {latestExecution && !latestExecution.success && (
            <Alert severity="warning">{latestExecution.error || 'The last execution failed.'}</Alert>
          )}
          <TextField
            label="Model Response (most recent execution)"
            multiline
            rows={8}
            fullWidth
            value={latestExecution?.output ?? ''}
            slotProps={{ input: { readOnly: true } }}
          />
          {latestExecution && (
            <Stack direction="row" spacing={1}>
              <Chip size="small" label={`${latestExecution.totalTokens} tokens`} />
              <Chip size="small" label={`${latestExecution.latencyMs} ms`} />
              <Chip
                size="small"
                color={latestExecution.success ? 'success' : 'error'}
                label={latestExecution.success ? 'Success' : 'Failed'}
              />
            </Stack>
          )}

          {recentTests.length > 0 && (
            <>
              <Divider />
              <Typography variant="subtitle2">Recent test runs for this prompt</Typography>
              <Stack direction="row" spacing={1} flexWrap="wrap">
                {recentTests.map((t) => (
                  <Chip key={t.testId} size="small" color={t.passed ? 'success' : 'error'} label={`${t.passed ? 'Passed' : 'Failed'} · ${t.score}`} />
                ))}
              </Stack>
            </>
          )}

          <Divider />
          <Typography variant="h6">Recent Executions</Typography>
          {executions.length === 0 ? (
            <EmptyState title="No executions yet" description="Run Execute above to send a real prompt to a model." dense />
          ) : (
            <Table>
              <TableHead>
                <TableRow>
                  <TableCell>Model</TableCell>
                  <TableCell>Tokens</TableCell>
                  <TableCell>Latency</TableCell>
                  <TableCell>Cost</TableCell>
                  <TableCell>Status</TableCell>
                </TableRow>
              </TableHead>
              <TableBody>
                {executions.slice(0, 10).map((run) => (
                  <TableRow hover key={run.executionId}>
                    <TableCell>{run.provider ? `${run.provider} · ${run.modelId}` : run.modelId}</TableCell>
                    <TableCell>{run.totalTokens}</TableCell>
                    <TableCell>{run.latencyMs} ms</TableCell>
                    <TableCell>${run.cost.toFixed(4)}</TableCell>
                    <TableCell>
                      <Chip color={run.success ? 'success' : 'error'} size="small" label={run.success ? 'Success' : 'Failed'} />
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </Stack>
      </CardContent>
    </Card>
  );
}
