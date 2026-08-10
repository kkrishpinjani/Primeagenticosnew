'use client';

import * as React from 'react';
import {
  Box,
  Button,
  Checkbox,
  Chip,
  CircularProgress,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  Divider,
  FormControlLabel,
  Grid,
  MenuItem,
  Slider,
  Stack,
  Switch,
  TextField,
  Typography,
} from '@mui/material';
import MemoryIcon from '@mui/icons-material/Memory';
import SchemaIcon from '@mui/icons-material/Schema';
import { zodResolver } from '@hookform/resolvers/zod';
import { Controller, useForm } from 'react-hook-form';
import { z } from 'zod';

import ToolIcon from '@/components/common/ToolIcon';
import { llmApi, type LlmModel } from '@/services/runtimeApi';
import type { Agent, AgentFormData, EngineOption, ToolSummary } from '@/types/agent';

const schema = z.object({
  name: z.string().min(2, 'Name must be at least 2 characters').max(140),
  description: z.string().max(2000),
  role: z.string().min(2, 'Role is required').max(120),
  llmProvider: z.string().min(1),
  llmModel: z.string().min(1),
  temperature: z.number().min(0).max(2),
  maxTokens: z.number().int().min(256).max(200_000),
  systemPrompt: z.string().max(8000),
  engine: z.enum(['native', 'langchain', 'deepagents']),
  memoryEnabled: z.boolean(),
  graphragEnabled: z.boolean(),
  toolIds: z.array(z.string()),
});

const EMPTY: AgentFormData = {
  name: '',
  description: '',
  role: 'Specialist',
  llmProvider: 'ollama',
  llmModel: '',
  temperature: 0.3,
  maxTokens: 8192,
  systemPrompt: '',
  engine: 'native',
  memoryEnabled: true,
  graphragEnabled: false,
  toolIds: [],
};

interface AgentFormDialogProps {
  open: boolean;
  agent: Agent | null;
  tools: ToolSummary[];
  onClose: () => void;
  onSubmit: (data: AgentFormData) => Promise<void>;
}

export default function AgentFormDialog({
  open,
  agent,
  tools,
  onClose,
  onSubmit,
}: AgentFormDialogProps) {
  const {
    control,
    register,
    handleSubmit,
    reset,
    watch,
    setValue,
    formState: { errors, isSubmitting },
  } = useForm<AgentFormData>({
    resolver: zodResolver(schema),
    defaultValues: EMPTY,
  });

  // Repopulate whenever the dialog opens for a different agent.
  React.useEffect(() => {
    if (!open) return;
    reset(
      agent
        ? {
            name: agent.name,
            description: agent.description,
            role: agent.role,
            llmProvider: agent.llmProvider,
            llmModel: agent.llmModel,
            temperature: agent.temperature,
            maxTokens: agent.maxTokens,
            systemPrompt: agent.systemPrompt,
            engine: agent.engine,
            memoryEnabled: agent.memoryEnabled,
            graphragEnabled: agent.graphragEnabled,
            toolIds: agent.tools.map((t) => t.toolId),
          }
        : EMPTY,
    );
  }, [open, agent, reset]);

  const selectedTools = watch('toolIds');

  // Models are whatever is actually pulled on this machine — never a hardcoded
  // list, so an agent cannot be configured with something that cannot run.
  const [models, setModels] = React.useState<LlmModel[]>([]);
  const [modelError, setModelError] = React.useState<string | null>(null);
  const [agentEngines, setAgentEngines] = React.useState<EngineOption[]>([]);

  React.useEffect(() => {
    if (!open) return;
    llmApi.agentEngines().then((r) => setAgentEngines(r.engines)).catch(() => setAgentEngines([]));
  }, [open]);

  React.useEffect(() => {
    if (!open) return;
    llmApi
      .models()
      .then((res) => {
        // Embedding models cannot answer a chat turn; keep them out.
        const usable = res.models.filter((m) => !m.value.startsWith('nomic-embed'));
        setModels(usable);
        setModelError(null);
        // A new agent needs a valid default; the form opens before this resolves.
        if (!watch('llmModel') && usable.length) {
          setValue('llmModel', res.defaultModel || usable[0].value);
        }
      })
      .catch((err) =>
        setModelError(err instanceof Error ? err.message : 'Cannot reach the model server'),
      );
  }, [open]);

  const toggleTool = (toolId: string) => {
    const next = selectedTools.includes(toolId)
      ? selectedTools.filter((id) => id !== toolId)
      : [...selectedTools, toolId];
    setValue('toolIds', next, { shouldDirty: true });
  };

  return (
    <Dialog
      open={open}
      onClose={isSubmitting ? undefined : onClose}
      maxWidth="md"
      fullWidth
      slotProps={{ paper: { sx: { borderRadius: 3 } } }}
    >
      <Box component="form" onSubmit={handleSubmit(onSubmit)}>
        {/* component="div": DialogTitle renders an <h2> by default, which cannot
            legally contain the <h6> that Typography variant="h6" produces. */}
        <DialogTitle component="div" sx={{ pb: 1 }}>
          <Typography variant="h6">{agent ? 'Edit agent' : 'Create agent'}</Typography>
          <Typography variant="caption" sx={{ color: 'text.secondary' }}>
            {agent
              ? `Editing ${agent.agentId}`
              : 'Define the model, behaviour and tools this agent can use.'}
          </Typography>
        </DialogTitle>

        <Divider />

        <DialogContent>
          <Grid container spacing={2.5} sx={{ mt: 0 }}>
            <Grid size={{ xs: 12, sm: 7 }}>
              <TextField
                {...register('name')}
                label="Agent name"
                fullWidth
                autoFocus
                error={Boolean(errors.name)}
                helperText={errors.name?.message}
              />
            </Grid>
            <Grid size={{ xs: 12, sm: 5 }}>
              <TextField
                {...register('role')}
                label="Role"
                fullWidth
                error={Boolean(errors.role)}
                helperText={errors.role?.message ?? 'e.g. Legal Reviewer'}
              />
            </Grid>

            <Grid size={12}>
              <TextField
                {...register('description')}
                label="Description"
                fullWidth
                multiline
                rows={2}
                error={Boolean(errors.description)}
                helperText={errors.description?.message}
              />
            </Grid>

            <Grid size={{ xs: 12, sm: 4 }}>
              <Controller
                name="llmProvider"
                control={control}
                render={({ field }) => (
                  <TextField
                    {...field}
                    label="Provider"
                    fullWidth
                    disabled
                    helperText="Local runtime"
                  />
                )}
              />
            </Grid>
            <Grid size={{ xs: 12, sm: 8 }}>
              <Controller
                name="llmModel"
                control={control}
                render={({ field }) => (
                  <TextField
                    {...field}
                    select={models.length > 0}
                    label="Model"
                    fullWidth
                    error={Boolean(modelError)}
                    helperText={
                      modelError
                        ? `${modelError} — start Ollama, then reopen this dialog.`
                        : models.length === 0
                          ? 'Loading installed models…'
                          : 'Only models pulled on this machine are listed.'
                    }
                  >
                    {models.map((m) => (
                      <MenuItem key={m.value} value={m.value}>
                        {m.label}
                      </MenuItem>
                    ))}
                  </TextField>
                )}
              />
            </Grid>

            <Grid size={{ xs: 12, sm: 7 }}>
              <Typography variant="caption" sx={{ color: 'text.secondary' }}>
                Temperature — {watch('temperature')}
              </Typography>
              <Controller
                name="temperature"
                control={control}
                render={({ field }) => (
                  <Slider
                    {...field}
                    min={0}
                    max={2}
                    step={0.05}
                    valueLabelDisplay="auto"
                    marks={[
                      { value: 0, label: 'Precise' },
                      { value: 1, label: 'Balanced' },
                      { value: 2, label: 'Creative' },
                    ]}
                    onChange={(_, v) => field.onChange(v as number)}
                    sx={{ mt: 1 }}
                  />
                )}
              />
            </Grid>
            <Grid size={{ xs: 12, sm: 5 }}>
              <TextField
                {...register('maxTokens', { valueAsNumber: true })}
                label="Max tokens"
                type="number"
                fullWidth
                error={Boolean(errors.maxTokens)}
                helperText={errors.maxTokens?.message}
              />
            </Grid>

            <Grid size={12}>
              <Controller
                name="engine"
                control={control}
                render={({ field }) => (
                  <TextField
                    {...field}
                    select
                    label="Execution runtime"
                    fullWidth
                    helperText={
                      agentEngines.find((e) => e.value === field.value)?.detail ??
                      'Which runtime executes this agent.'
                    }
                  >
                    {agentEngines.map((e) => (
                      <MenuItem key={e.value} value={e.value} disabled={!e.available}>
                        {e.label}
                        {!e.available && ' — not installed'}
                      </MenuItem>
                    ))}
                  </TextField>
                )}
              />
            </Grid>

            <Grid size={12}>
              <TextField
                {...register('systemPrompt')}
                label="System prompt"
                fullWidth
                multiline
                rows={4}
                placeholder="You are a senior analyst who…"
                error={Boolean(errors.systemPrompt)}
                helperText={errors.systemPrompt?.message}
              />
            </Grid>

            <Grid size={12}>
              <Stack direction={{ xs: 'column', sm: 'row' }} spacing={2}>
                <Controller
                  name="memoryEnabled"
                  control={control}
                  render={({ field }) => (
                    <FormControlLabel
                      control={<Switch {...field} checked={field.value} />}
                      label={
                        <Stack direction="row" spacing={0.75} alignItems="center">
                          <MemoryIcon sx={{ fontSize: 17 }} />
                          <Typography variant="body2">Memory</Typography>
                        </Stack>
                      }
                    />
                  )}
                />
                <Controller
                  name="graphragEnabled"
                  control={control}
                  render={({ field }) => (
                    <FormControlLabel
                      control={<Switch {...field} checked={field.value} />}
                      label={
                        <Stack direction="row" spacing={0.75} alignItems="center">
                          <SchemaIcon sx={{ fontSize: 17 }} />
                          <Typography variant="body2">GraphRAG</Typography>
                        </Stack>
                      }
                    />
                  )}
                />
              </Stack>
            </Grid>

            <Grid size={12}>
              <Typography variant="subtitle2" sx={{ mb: 1 }}>
                Attached tools
                <Chip size="small" label={selectedTools.length} sx={{ ml: 1 }} />
              </Typography>
              <Stack
                sx={(t) => ({
                  maxHeight: 210,
                  overflowY: 'auto',
                  border: 1,
                  borderColor: t.vars.palette.divider,
                  borderRadius: 2,
                  p: 0.5,
                })}
              >
                {tools.map((tool) => {
                  const checked = selectedTools.includes(tool.toolId);
                  const unavailable = tool.status !== 'Loaded';
                  return (
                    <FormControlLabel
                      key={tool.toolId}
                      onChange={() => !unavailable && toggleTool(tool.toolId)}
                      disabled={unavailable}
                      control={<Checkbox checked={checked} size="small" />}
                      sx={{ m: 0, px: 1, py: 0.5, borderRadius: 1.5 }}
                      label={
                        <Stack direction="row" spacing={1.25} alignItems="center">
                          <ToolIcon slug={tool.icon} fontSize={17} />
                          <Box>
                            {/* component="span": a Chip is a <div>, and body2
                                would otherwise wrap it in a <p>. */}
                            <Stack direction="row" spacing={1} alignItems="center">
                              <Typography
                                component="span"
                                variant="body2"
                                sx={{ fontWeight: 550 }}
                              >
                                {tool.name}
                              </Typography>
                              {unavailable && (
                                <Chip size="small" label={tool.status} sx={{ height: 17 }} />
                              )}
                            </Stack>
                            <Typography variant="caption" sx={{ color: 'text.disabled' }}>
                              {tool.category}
                            </Typography>
                          </Box>
                        </Stack>
                      }
                    />
                  );
                })}
              </Stack>
            </Grid>
          </Grid>
        </DialogContent>

        <Divider />

        <DialogActions sx={{ px: 3, py: 2 }}>
          <Button variant="text" onClick={onClose} disabled={isSubmitting}>
            Cancel
          </Button>
          <Button
            type="submit"
            variant="contained"
            disabled={isSubmitting}
            startIcon={isSubmitting ? <CircularProgress size={16} color="inherit" /> : null}
          >
            {agent ? 'Save changes' : 'Create agent'}
          </Button>
        </DialogActions>
      </Box>
    </Dialog>
  );
}
