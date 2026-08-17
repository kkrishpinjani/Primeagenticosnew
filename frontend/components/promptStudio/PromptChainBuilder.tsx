'use client';

import * as React from 'react';
import { Add, ArrowDownward, ArrowUpward, CheckCircle, Delete, Edit, Error as ErrorIcon, Hub, PlayArrow, Remove } from '@mui/icons-material';
import {
  Alert,
  Box,
  Button,
  Card,
  CardContent,
  Chip,
  CircularProgress,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  Divider,
  FormControl,
  Grid,
  InputLabel,
  List,
  ListItem,
  ListItemText,
  MenuItem,
  Paper,
  Select,
  Stack,
  TextField,
  Typography,
} from '@mui/material';

import { EmptyState } from '@/components/common/StateViews';
import llmOpsService from '@/services/llmops';
import promptStudioService from '@/services/promptStudio';
import type { AIModel } from '@/types/llmops';
import type { ChainStepResult, Prompt, PromptChain, PromptChainRun, PromptChainStep } from '@/types/promptStudio';

interface PromptChainBuilderProps {
  chains: PromptChain[];
  prompts: Prompt[];
  onCreate: (chain: Partial<PromptChain>) => Promise<void>;
  onUpdate: (chainId: string, chain: Partial<PromptChain>) => Promise<void>;
  onDelete: (chainId: string) => Promise<void>;
}

const EMPTY_CHAIN: Partial<PromptChain> = { name: '', description: '', version: '1.0.0', owner: '' };

const NODE_TYPES = ['Prompt', 'RAG', 'Tool', 'Agent', 'Condition', 'Loop', 'Memory', 'Output'];

export default function PromptChainBuilder({ chains, prompts, onCreate, onUpdate, onDelete }: PromptChainBuilderProps) {
  const [dialog, setDialog] = React.useState(false);
  const [editing, setEditing] = React.useState<Partial<PromptChain>>(EMPTY_CHAIN);
  const [busy, setBusy] = React.useState(false);

  const [managing, setManaging] = React.useState<PromptChain | null>(null);

  async function saveChain() {
    setBusy(true);
    try {
      if (editing.chainId) {
        await onUpdate(editing.chainId, editing);
      } else {
        await onCreate(editing);
      }
      setEditing(EMPTY_CHAIN);
      setDialog(false);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Stack spacing={3}>
      <Box display="flex" justifyContent="space-between" alignItems="center">
        <Typography variant="h6">Prompt Chain Builder</Typography>
        <Button
          variant="contained"
          startIcon={<Add />}
          onClick={() => {
            setEditing(EMPTY_CHAIN);
            setDialog(true);
          }}
        >
          New Chain
        </Button>
      </Box>

      <Grid container spacing={2}>
        <Grid size={{ xs: 12, md: 6 }}>
          <Card>
            <CardContent>
              <Typography variant="h4">{chains.length}</Typography>
              <Typography>Chains</Typography>
            </CardContent>
          </Card>
        </Grid>
        <Grid size={{ xs: 12, md: 6 }}>
          <Card>
            <CardContent>
              <Typography variant="h4">{NODE_TYPES.length}</Typography>
              <Typography>Node Types</Typography>
            </CardContent>
          </Card>
        </Grid>
      </Grid>

      <Card>
        <CardContent>
          <Stack spacing={1}>
            <Typography variant="h6">Node Palette</Typography>
            <Typography variant="body2" color="text.secondary">
              Only <strong>Prompt</strong> steps are real and executable — click &quot;Manage Steps&quot; on a chain
              below to add existing prompts in order and run the chain for real against a local model. RAG, Tool,
              Agent, Condition, Loop and Memory nodes are shown for reference but aren&apos;t built yet.
            </Typography>
            <Divider sx={{ my: 1 }} />
            <Stack direction="row" spacing={1} flexWrap="wrap">
              {NODE_TYPES.map((node) => (
                <Chip key={node} icon={<Hub />} label={node} color={node === 'Prompt' ? 'primary' : 'default'} />
              ))}
            </Stack>
          </Stack>
        </CardContent>
      </Card>

      <Card>
        <CardContent>
          <Typography variant="h6">Prompt Chains</Typography>
          <Divider sx={{ my: 2 }} />
          {chains.length === 0 ? (
            <EmptyState title="No chains yet" description="Create a chain, then add prompt steps and run it for real." dense />
          ) : (
            <List>
              {chains.map((chain) => (
                <ListItem
                  key={chain.chainId}
                  secondaryAction={
                    <Stack direction="row">
                      <Button startIcon={<PlayArrow />} onClick={() => setManaging(chain)}>
                        Manage Steps
                      </Button>
                      <Button
                        startIcon={<Edit />}
                        onClick={() => {
                          setEditing(chain);
                          setDialog(true);
                        }}
                      >
                        Edit
                      </Button>
                      <Button color="error" startIcon={<Delete />} onClick={() => void onDelete(chain.chainId)}>
                        Delete
                      </Button>
                    </Stack>
                  }
                >
                  <ListItemText primary={chain.name} secondary={`${chain.version} · ${chain.owner}`} />
                </ListItem>
              ))}
            </List>
          )}
        </CardContent>
      </Card>

      <Dialog open={dialog} onClose={() => setDialog(false)} fullWidth maxWidth="md">
        <DialogTitle>{editing.chainId ? 'Edit Chain' : 'New Chain'}</DialogTitle>
        <DialogContent>
          <Stack spacing={2} mt={2}>
            <TextField
              label="Chain Name"
              fullWidth
              value={editing.name ?? ''}
              onChange={(e) => setEditing({ ...editing, name: e.target.value })}
            />
            <TextField
              label="Description"
              fullWidth
              multiline
              rows={3}
              value={editing.description ?? ''}
              onChange={(e) => setEditing({ ...editing, description: e.target.value })}
            />
            <TextField
              label="Owner"
              fullWidth
              value={editing.owner ?? ''}
              onChange={(e) => setEditing({ ...editing, owner: e.target.value })}
            />
          </Stack>
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setDialog(false)}>Cancel</Button>
          <Button variant="contained" disabled={busy} onClick={() => void saveChain()}>
            Save
          </Button>
        </DialogActions>
      </Dialog>

      {managing && (
        <ChainStepsDialog chain={managing} prompts={prompts} onClose={() => setManaging(null)} />
      )}
    </Stack>
  );
}

function ChainStepsDialog({ chain, prompts, onClose }: { chain: PromptChain; prompts: Prompt[]; onClose: () => void }) {
  const [steps, setSteps] = React.useState<PromptChainStep[]>([]);
  const [models, setModels] = React.useState<AIModel[]>([]);
  const [runs, setRuns] = React.useState<PromptChainRun[]>([]);
  const [addPromptId, setAddPromptId] = React.useState('');
  const [modelId, setModelId] = React.useState('');
  const [input, setInput] = React.useState('');
  const [loading, setLoading] = React.useState(true);
  const [executing, setExecuting] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [lastRun, setLastRun] = React.useState<PromptChainRun | null>(null);

  const loadAll = React.useCallback(async () => {
    setLoading(true);
    try {
      const [stepData, modelData, runData] = await Promise.all([
        promptStudioService.chainSteps(chain.chainId),
        llmOpsService.models(),
        promptStudioService.chainRuns(chain.chainId),
      ]);
      setSteps(stepData);
      setModels(modelData);
      setRuns(runData);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load chain data.');
    } finally {
      setLoading(false);
    }
  }, [chain.chainId]);

  React.useEffect(() => {
    void loadAll();
  }, [loadAll]);

  React.useEffect(() => {
    if (!modelId && models.length > 0) setModelId(models[0].modelId);
  }, [models, modelId]);

  async function addStep() {
    if (!addPromptId) return;
    setError(null);
    try {
      await promptStudioService.addChainStep(chain.chainId, { promptId: addPromptId });
      setAddPromptId('');
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not add step.');
    }
  }

  async function removeStep(stepId: string) {
    setError(null);
    try {
      await promptStudioService.removeChainStep(chain.chainId, stepId);
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not remove step.');
    }
  }

  async function moveStep(index: number, direction: -1 | 1) {
    const next = [...steps];
    const target = index + direction;
    if (target < 0 || target >= next.length) return;
    [next[index], next[target]] = [next[target], next[index]];
    setSteps(next);
    try {
      await promptStudioService.reorderChainSteps(
        chain.chainId,
        next.map((s) => s.stepId),
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not reorder steps.');
      await loadAll();
    }
  }

  async function runChain() {
    setError(null);
    setExecuting(true);
    try {
      const run = await promptStudioService.executeChain(chain.chainId, modelId, input);
      setLastRun(run);
      setRuns((prev) => [run, ...prev]);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Chain execution failed.');
    } finally {
      setExecuting(false);
    }
  }

  return (
    <Dialog open onClose={onClose} maxWidth="md" fullWidth>
      <DialogTitle>{chain.name} — Steps &amp; Execution</DialogTitle>
      <DialogContent>
        {loading ? (
          <Box py={4} display="flex" justifyContent="center">
            <CircularProgress size={28} />
          </Box>
        ) : (
          <Stack spacing={2} mt={1}>
            {error && <Alert severity="error">{error}</Alert>}

            <Typography variant="subtitle2">Steps (run in order)</Typography>
            {steps.length === 0 ? (
              <Typography variant="body2" color="text.secondary">
                No steps yet — add an existing prompt below to build the pipeline.
              </Typography>
            ) : (
              <Stack spacing={1}>
                {steps.map((step, index) => (
                  <Paper key={step.stepId} variant="outlined" sx={{ p: 1.5 }}>
                    <Stack direction="row" alignItems="center" spacing={1}>
                      <Chip size="small" label={index + 1} />
                      <Typography sx={{ flexGrow: 1 }}>{step.label || step.promptName || step.promptId}</Typography>
                      <Button size="small" disabled={index === 0} onClick={() => void moveStep(index, -1)}>
                        <ArrowUpward fontSize="small" />
                      </Button>
                      <Button size="small" disabled={index === steps.length - 1} onClick={() => void moveStep(index, 1)}>
                        <ArrowDownward fontSize="small" />
                      </Button>
                      <Button size="small" color="error" onClick={() => void removeStep(step.stepId)}>
                        <Remove fontSize="small" />
                      </Button>
                    </Stack>
                  </Paper>
                ))}
              </Stack>
            )}

            <Stack direction="row" spacing={1}>
              <FormControl fullWidth>
                <InputLabel>Add Prompt Step</InputLabel>
                <Select value={addPromptId} label="Add Prompt Step" onChange={(e) => setAddPromptId(e.target.value)}>
                  {prompts.map((p) => (
                    <MenuItem key={p.promptId} value={p.promptId}>
                      {p.name}
                    </MenuItem>
                  ))}
                </Select>
              </FormControl>
              <Button variant="outlined" disabled={!addPromptId} onClick={() => void addStep()}>
                Add
              </Button>
            </Stack>

            <Divider />
            <Typography variant="subtitle2">Run this chain for real</Typography>
            <Alert severity="info" variant="outlined">
              Each step&apos;s real prompt is sent to the model in order; each step&apos;s real response becomes the
              next step&apos;s input.
            </Alert>
            <Grid container spacing={2}>
              <Grid size={{ xs: 12, md: 6 }}>
                <FormControl fullWidth>
                  <InputLabel>Model</InputLabel>
                  <Select value={modelId} label="Model" onChange={(e) => setModelId(e.target.value)}>
                    {models.map((m) => (
                      <MenuItem key={m.modelId} value={m.modelId}>
                        {m.name} {m.owner === 'local-ollama' ? '(local)' : '(not locally reachable)'}
                      </MenuItem>
                    ))}
                  </Select>
                </FormControl>
              </Grid>
              <Grid size={{ xs: 12, md: 6 }}>
                <TextField fullWidth label="Initial Input" value={input} onChange={(e) => setInput(e.target.value)} />
              </Grid>
            </Grid>
            <Button
              variant="contained"
              startIcon={<PlayArrow />}
              disabled={executing || steps.length === 0 || !modelId}
              onClick={() => void runChain()}
            >
              {executing ? 'Running…' : 'Execute Chain'}
            </Button>

            {lastRun && (
              <Paper variant="outlined" sx={{ p: 2 }}>
                <Stack spacing={1}>
                  <Stack direction="row" spacing={1} alignItems="center">
                    {lastRun.success ? (
                      <Chip size="small" color="success" icon={<CheckCircle />} label="Success" />
                    ) : (
                      <Chip size="small" color="error" icon={<ErrorIcon />} label="Failed" />
                    )}
                    <Chip size="small" label={`${lastRun.totalLatencyMs} ms total`} />
                    <Chip size="small" label={`${lastRun.totalTokens} tokens total`} />
                  </Stack>
                  {lastRun.error && <Alert severity="error">{lastRun.error}</Alert>}
                  {lastRun.steps.map((s: ChainStepResult, i: number) => (
                    <Paper key={s.stepId} variant="outlined" sx={{ p: 1.5, bgcolor: 'action.hover' }}>
                      <Typography variant="caption" color="text.secondary">
                        Step {i + 1}: {s.promptName || s.promptId} · {s.latencyMs} ms · {s.tokens} tokens
                      </Typography>
                      <Typography variant="body2" sx={{ whiteSpace: 'pre-wrap' }}>
                        {s.output}
                      </Typography>
                    </Paper>
                  ))}
                </Stack>
              </Paper>
            )}

            {runs.length > 0 && (
              <>
                <Divider />
                <Typography variant="subtitle2">Run history ({runs.length})</Typography>
                <Stack spacing={0.5}>
                  {runs.slice(0, 5).map((r) => (
                    <Stack key={r.runId} direction="row" spacing={1} alignItems="center">
                      <Chip size="small" color={r.success ? 'success' : 'error'} label={r.success ? 'OK' : 'Failed'} />
                      <Typography variant="caption">
                        {new Date(r.executedAt).toLocaleString()} · {r.totalLatencyMs} ms · {r.steps.length} step(s)
                      </Typography>
                    </Stack>
                  ))}
                </Stack>
              </>
            )}
          </Stack>
        )}
      </DialogContent>
      <DialogActions>
        <Button onClick={onClose}>Close</Button>
      </DialogActions>
    </Dialog>
  );
}
