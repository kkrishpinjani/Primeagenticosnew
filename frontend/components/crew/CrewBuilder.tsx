'use client';

import * as React from 'react';
import {
  Autocomplete,
  Avatar,
  Box,
  Button,
  Chip,
  Divider,
  FormControlLabel,
  Grid,
  IconButton,
  MenuItem,
  Stack,
  Switch,
  TextField,
  ToggleButton,
  ToggleButtonGroup,
  Tooltip,
  Typography,
} from '@mui/material';
import AddIcon from '@mui/icons-material/Add';
import ArrowDownwardIcon from '@mui/icons-material/ArrowDownward';
import ArrowUpwardIcon from '@mui/icons-material/ArrowUpward';
import DeleteIcon from '@mui/icons-material/DeleteOutline';
import { AnimatePresence, motion } from 'framer-motion';

import { AgentStatusChip } from '@/components/common/RuntimeChips';
import { EmptyState } from '@/components/common/StateViews';
import { llmApi } from '@/services/runtimeApi';
import type {
  Agent,
  CrewEngine,
  CrewFormData,
  EngineOption,
  ExecutionOrder,
} from '@/types/agent';

const ORDER_HELP: Record<ExecutionOrder, string> = {
  sequential: 'Members run in order; each one receives the previous step’s output.',
  hierarchical: 'The manager plans, delegates to each member, then synthesises the result.',
  parallel: 'All members run independently against the same brief.',
};

const WORKFLOWS = ['contract-intake', 'invoice-received', 'vendor-onboarding', 'ticket-triage'];

interface CrewBuilderProps {
  value: CrewFormData;
  agents: Agent[];
  onChange: (next: CrewFormData) => void;
}

export default function CrewBuilder({ value, agents, onChange }: CrewBuilderProps) {
  const [pending, setPending] = React.useState<Agent | null>(null);
  const [engines, setEngines] = React.useState<EngineOption[]>([]);

  React.useEffect(() => {
    llmApi.engines().then((r) => setEngines(r.engines)).catch(() => setEngines([]));
  }, []);

  const patch = (partial: Partial<CrewFormData>) => onChange({ ...value, ...partial });

  const selectedEngine = engines.find((e) => e.value === value.engine);

  const byId = React.useMemo(
    () => new Map(agents.map((a) => [a.agentId, a])),
    [agents],
  );

  const available = agents.filter((a) => !value.members.some((m) => m.agentId === a.agentId));

  const addMember = () => {
    if (!pending) return;
    patch({ members: [...value.members, { agentId: pending.agentId, role: 'Worker' }] });
    setPending(null);
  };

  const removeMember = (agentId: string) =>
    patch({ members: value.members.filter((m) => m.agentId !== agentId) });

  const setRole = (agentId: string, role: string) =>
    patch({
      members: value.members.map((m) => (m.agentId === agentId ? { ...m, role } : m)),
    });

  const move = (index: number, delta: number) => {
    const next = [...value.members];
    const target = index + delta;
    if (target < 0 || target >= next.length) return;
    [next[index], next[target]] = [next[target], next[index]];
    patch({ members: next });
  };

  return (
    <Grid container spacing={2.5}>
      <Grid size={{ xs: 12, md: 7 }}>
        <TextField
          label="Crew name"
          fullWidth
          value={value.name}
          onChange={(e) => patch({ name: e.target.value })}
        />
      </Grid>

      <Grid size={{ xs: 12, md: 5 }}>
        <TextField
          select
          label="Manager agent"
          fullWidth
          value={value.managerAgentId ?? ''}
          onChange={(e) => patch({ managerAgentId: e.target.value || null })}
          helperText="Coordinates the crew in hierarchical mode"
        >
          <MenuItem value="">
            <em>None</em>
          </MenuItem>
          {agents.map((a) => (
            <MenuItem key={a.agentId} value={a.agentId}>
              {a.name}
            </MenuItem>
          ))}
        </TextField>
      </Grid>

      <Grid size={12}>
        <TextField
          label="Description"
          fullWidth
          multiline
          rows={2}
          value={value.description}
          onChange={(e) => patch({ description: e.target.value })}
        />
      </Grid>

      <Grid size={12}>
        <Typography variant="subtitle2" sx={{ mb: 1 }}>
          Execution engine
        </Typography>
        <ToggleButtonGroup
          exclusive
          fullWidth
          value={value.engine}
          onChange={(_, v) => v && patch({ engine: v as CrewEngine })}
          sx={{ mb: 1 }}
        >
          {engines.map((engine) => (
            <ToggleButton
              key={engine.value}
              value={engine.value}
              disabled={!engine.available}
              sx={{ py: 1 }}
            >
              {engine.label}
            </ToggleButton>
          ))}
        </ToggleButtonGroup>
        <Typography variant="caption" sx={{ color: 'text.secondary', display: 'block' }}>
          {selectedEngine?.detail ?? 'Loading available engines…'}
        </Typography>
        {value.engine === 'crewai' && (
          <Typography variant="caption" sx={{ color: 'warning.main', display: 'block', mt: 0.5 }}>
            Note: CrewAI owns its own execution loop, so a crew run on this engine
            cannot pause at a mid-run approval gate. Use the native runtime if this
            crew needs human sign-off partway through.
          </Typography>
        )}
      </Grid>

      <Grid size={12}>
        <Typography variant="subtitle2" sx={{ mb: 1 }}>
          Execution order
        </Typography>
        <ToggleButtonGroup
          exclusive
          fullWidth
          value={value.executionOrder}
          onChange={(_, v) => v && patch({ executionOrder: v as ExecutionOrder })}
          sx={{ mb: 1 }}
        >
          {(['sequential', 'hierarchical', 'parallel'] as ExecutionOrder[]).map((o) => (
            <ToggleButton key={o} value={o} sx={{ textTransform: 'capitalize', py: 1 }}>
              {o}
            </ToggleButton>
          ))}
        </ToggleButtonGroup>
        <Typography variant="caption" sx={{ color: 'text.secondary' }}>
          {ORDER_HELP[value.executionOrder]}
        </Typography>
      </Grid>

      <Grid size={{ xs: 12, sm: 6 }}>
        <TextField
          select
          label="Workflow binding"
          fullWidth
          value={value.workflowBinding ?? ''}
          onChange={(e) => patch({ workflowBinding: e.target.value || null })}
          helperText="Trigger this crew from a workflow event"
        >
          <MenuItem value="">
            <em>Not bound</em>
          </MenuItem>
          {WORKFLOWS.map((w) => (
            <MenuItem key={w} value={w}>
              {w}
            </MenuItem>
          ))}
        </TextField>
      </Grid>

      <Grid size={{ xs: 12, sm: 6 }}>
        <FormControlLabel
          sx={{ mt: 1 }}
          control={
            <Switch
              checked={value.sharedMemory}
              onChange={(e) => patch({ sharedMemory: e.target.checked })}
            />
          }
          label={
            <Box>
              <Typography variant="body2">Shared memory</Typography>
              <Typography variant="caption" sx={{ color: 'text.disabled' }}>
                Members read and write one common context
              </Typography>
            </Box>
          }
        />
      </Grid>

      <Grid size={12}>
        <Divider sx={{ my: 1 }} />
        <Stack direction="row" alignItems="center" justifyContent="space-between" sx={{ mb: 1.5 }}>
          <Typography variant="subtitle2">
            Crew members
            <Chip size="small" label={value.members.length} sx={{ ml: 1 }} />
          </Typography>
        </Stack>

        <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1} sx={{ mb: 2 }}>
          <Autocomplete
            size="small"
            sx={{ flex: 1 }}
            options={available}
            value={pending}
            onChange={(_, v) => setPending(v)}
            getOptionLabel={(a) => `${a.name} — ${a.role}`}
            renderInput={(params) => <TextField {...params} label="Add an agent" />}
            noOptionsText="Every agent is already in this crew"
          />
          <Button startIcon={<AddIcon />} onClick={addMember} disabled={!pending}>
            Add
          </Button>
        </Stack>

        {value.members.length === 0 ? (
          <EmptyState
            dense
            title="No members yet"
            description="Add at least one agent — a crew cannot run empty."
          />
        ) : (
          <Stack spacing={1}>
            <AnimatePresence initial={false}>
              {value.members.map((member, i) => {
                const agent = byId.get(member.agentId);
                return (
                  <Stack
                    key={member.agentId}
                    component={motion.div}
                    layout
                    initial={{ opacity: 0, y: -8 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, x: -20 }}
                    transition={{ duration: 0.24 }}
                    direction="row"
                    alignItems="center"
                    spacing={1.5}
                    sx={(t) => ({
                      p: 1.25,
                      borderRadius: 2.5,
                      border: 1,
                      borderColor: t.vars.palette.divider,
                      bgcolor: t.vars.palette.agentic.surfaceHover,
                    })}
                  >
                    <Chip
                      size="small"
                      label={i + 1}
                      color="primary"
                      sx={{ minWidth: 26, fontWeight: 700 }}
                    />
                    <Avatar
                      variant="rounded"
                      sx={{
                        width: 32,
                        height: 32,
                        fontSize: '0.75rem',
                        fontWeight: 700,
                        background: 'linear-gradient(135deg,#6366F1,#8B5CF6)',
                      }}
                    >
                      {agent?.name.slice(0, 2).toUpperCase() ?? '??'}
                    </Avatar>

                    <Box sx={{ flex: 1, minWidth: 0 }}>
                      <Typography variant="body2" sx={{ fontWeight: 600 }} noWrap>
                        {agent?.name ?? member.agentId}
                      </Typography>
                      {agent && <AgentStatusChip status={agent.status} />}
                    </Box>

                    <TextField
                      size="small"
                      label="Role"
                      value={member.role}
                      onChange={(e) => setRole(member.agentId, e.target.value)}
                      sx={{ width: 150 }}
                    />

                    <Stack>
                      <Tooltip title="Move up">
                        <span>
                          <IconButton size="small" disabled={i === 0} onClick={() => move(i, -1)}>
                            <ArrowUpwardIcon sx={{ fontSize: 15 }} />
                          </IconButton>
                        </span>
                      </Tooltip>
                      <Tooltip title="Move down">
                        <span>
                          <IconButton
                            size="small"
                            disabled={i === value.members.length - 1}
                            onClick={() => move(i, 1)}
                          >
                            <ArrowDownwardIcon sx={{ fontSize: 15 }} />
                          </IconButton>
                        </span>
                      </Tooltip>
                    </Stack>

                    <Tooltip title="Remove">
                      <IconButton
                        size="small"
                        color="error"
                        onClick={() => removeMember(member.agentId)}
                      >
                        <DeleteIcon fontSize="small" />
                      </IconButton>
                    </Tooltip>
                  </Stack>
                );
              })}
            </AnimatePresence>
          </Stack>
        )}
      </Grid>
    </Grid>
  );
}
