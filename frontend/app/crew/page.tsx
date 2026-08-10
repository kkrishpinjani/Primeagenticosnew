'use client';

import * as React from 'react';
import {
  Avatar,
  AvatarGroup,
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
  Grid,
  IconButton,
  Skeleton,
  Stack,
  ToggleButton,
  ToggleButtonGroup,
  Tooltip,
  Typography,
} from '@mui/material';
import AddIcon from '@mui/icons-material/Add';
import DeleteIcon from '@mui/icons-material/DeleteOutline';
import EditIcon from '@mui/icons-material/EditOutlined';
import HubIcon from '@mui/icons-material/Hub';
import MemoryIcon from '@mui/icons-material/Memory';
import PauseIcon from '@mui/icons-material/Pause';
import StopIcon from '@mui/icons-material/Stop';
import { motion } from 'framer-motion';
import { useSnackbar } from 'notistack';

import ConfirmDialog from '@/components/common/ConfirmDialog';
import PageHeader from '@/components/common/PageHeader';
import PanelCard from '@/components/common/PanelCard';
import { CrewStatusChip } from '@/components/common/RuntimeChips';
import { EmptyState, ErrorState } from '@/components/common/StateViews';
import CrewBuilder from '@/components/crew/CrewBuilder';
import CrewRunPanel from '@/components/crew/CrewRunPanel';
import AppShell from '@/components/layout/AppShell';
import { agentApi, crewApi, llmApi } from '@/services/runtimeApi';
import type {
  Agent,
  Crew,
  CrewEngine,
  CrewExecutionResult,
  CrewFormData,
  EngineOption,
} from '@/types/agent';

const EMPTY_FORM: CrewFormData = {
  name: '',
  description: '',
  managerAgentId: null,
  executionOrder: 'sequential',
  engine: 'native',
  sharedMemory: true,
  workflowBinding: null,
  members: [],
};

function toForm(crew: Crew): CrewFormData {
  return {
    name: crew.name,
    description: crew.description,
    managerAgentId: crew.managerAgentId,
    executionOrder: crew.executionOrder,
    engine: crew.engine,
    sharedMemory: crew.sharedMemory,
    workflowBinding: crew.workflowBinding,
    members: crew.members.map((m) => ({ agentId: m.agentId, role: m.role })),
  };
}

function CrewContent() {
  const { enqueueSnackbar } = useSnackbar();

  const [crews, setCrews] = React.useState<Crew[]>([]);
  const [agents, setAgents] = React.useState<Agent[]>([]);
  const [loading, setLoading] = React.useState(true);
  const [error, setError] = React.useState<string | null>(null);

  const [selectedId, setSelectedId] = React.useState<string | null>(null);
  const [running, setRunning] = React.useState(false);
  const [result, setResult] = React.useState<CrewExecutionResult | null>(null);

  const [editorOpen, setEditorOpen] = React.useState(false);
  const [form, setForm] = React.useState<CrewFormData>(EMPTY_FORM);
  const [editingId, setEditingId] = React.useState<string | null>(null);
  const [saving, setSaving] = React.useState(false);
  const [deleting, setDeleting] = React.useState<Crew | null>(null);

  const [engines, setEngines] = React.useState<EngineOption[]>([]);
  const [switchingEngine, setSwitchingEngine] = React.useState(false);

  React.useEffect(() => {
    llmApi.engines().then((r) => setEngines(r.engines)).catch(() => setEngines([]));
  }, []);

  const switchEngine = async (crew: Crew, engine: CrewEngine) => {
    if (crew.engine === engine) return;
    setSwitchingEngine(true);
    try {
      await crewApi.update(crew.crewId, { ...toForm(crew), engine });
      enqueueSnackbar(
        engine === 'crewai'
          ? 'Now running on the real CrewAI library'
          : 'Switched back to the native runtime',
        { variant: 'success' },
      );
      setResult(null);
      await load();
    } catch (err) {
      enqueueSnackbar(err instanceof Error ? err.message : 'Could not switch engine', {
        variant: 'error',
      });
    } finally {
      setSwitchingEngine(false);
    }
  };

  const load = React.useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [c, a] = await Promise.all([crewApi.list(), agentApi.list()]);
      setCrews(c);
      setAgents(a);
      setSelectedId((prev) => prev ?? c[0]?.crewId ?? null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load crews');
    } finally {
      setLoading(false);
    }
  }, []);

  React.useEffect(() => {
    void load();
  }, [load]);

  const selected = crews.find((c) => c.crewId === selectedId) ?? null;

  const openCreate = () => {
    setForm(EMPTY_FORM);
    setEditingId(null);
    setEditorOpen(true);
  };

  const openEdit = (crew: Crew) => {
    setForm(toForm(crew));
    setEditingId(crew.crewId);
    setEditorOpen(true);
  };

  const save = async () => {
    if (form.name.trim().length < 2) {
      enqueueSnackbar('Crew name must be at least 2 characters', { variant: 'warning' });
      return;
    }
    setSaving(true);
    try {
      const saved = editingId
        ? await crewApi.update(editingId, form)
        : await crewApi.create(form);
      enqueueSnackbar(`${saved.name} ${editingId ? 'updated' : 'created'}`, {
        variant: 'success',
      });
      setEditorOpen(false);
      setSelectedId(saved.crewId);
      await load();
    } catch (err) {
      enqueueSnackbar(err instanceof Error ? err.message : 'Save failed', { variant: 'error' });
    } finally {
      setSaving(false);
    }
  };

  const execute = async (brief: string) => {
    if (!selected) return;
    setRunning(true);
    setResult(null);
    try {
      const res = await crewApi.execute(selected.crewId, brief);
      setResult(res);
      enqueueSnackbar(
        res.success ? `${selected.name} completed` : `${selected.name} finished with errors`,
        { variant: res.success ? 'success' : 'warning' },
      );
      await load();
    } catch (err) {
      enqueueSnackbar(err instanceof Error ? err.message : 'Crew run failed', {
        variant: 'error',
      });
    } finally {
      setRunning(false);
    }
  };

  const control = async (action: 'pause' | 'stop') => {
    if (!selected) return;
    try {
      await (action === 'pause' ? crewApi.pause : crewApi.stop)(selected.crewId);
      enqueueSnackbar(`${selected.name} ${action === 'pause' ? 'paused' : 'stopped'}`, {
        variant: 'info',
      });
      await load();
    } catch (err) {
      enqueueSnackbar(err instanceof Error ? err.message : 'Action failed', { variant: 'error' });
    }
  };

  const confirmDelete = async () => {
    if (!deleting) return;
    try {
      await crewApi.remove(deleting.crewId);
      enqueueSnackbar(`${deleting.name} deleted`, { variant: 'success' });
      if (selectedId === deleting.crewId) setSelectedId(null);
      setDeleting(null);
      await load();
    } catch (err) {
      enqueueSnackbar(err instanceof Error ? err.message : 'Delete failed', { variant: 'error' });
    }
  };

  return (
    <Stack spacing={3}>
      <PageHeader
        title="Dynamic Crew"
        subtitle="Compose multiple agents into a coordinated team"
        actions={
          <Button startIcon={<AddIcon />} onClick={openCreate}>
            New crew
          </Button>
        }
      />

      {error ? (
        <Card>
          <CardContent>
            <ErrorState description={error} onRetry={load} />
          </CardContent>
        </Card>
      ) : loading ? (
        <Grid container spacing={2.5}>
          <Grid size={{ xs: 12, lg: 4 }}>
            <Skeleton variant="rounded" height={420} />
          </Grid>
          <Grid size={{ xs: 12, lg: 8 }}>
            <Skeleton variant="rounded" height={420} />
          </Grid>
        </Grid>
      ) : crews.length === 0 ? (
        <Card>
          <CardContent>
            <EmptyState
              icon={HubIcon}
              title="No crews yet"
              description="A crew coordinates several agents toward one objective."
              action={{ label: 'Create crew', onClick: openCreate }}
            />
          </CardContent>
        </Card>
      ) : (
        <Grid container spacing={2.5}>
          {/* Crew list */}
          <Grid size={{ xs: 12, lg: 4 }}>
            <Stack spacing={1.5}>
              {crews.map((crew, i) => {
                const active = crew.crewId === selectedId;
                return (
                  <Card
                    key={crew.crewId}
                    component={motion.div}
                    initial={{ opacity: 0, x: -12 }}
                    animate={{ opacity: 1, x: 0 }}
                    transition={{ duration: 0.35, delay: i * 0.07 }}
                    onClick={() => {
                      setSelectedId(crew.crewId);
                      setResult(null);
                    }}
                    sx={(t) => ({
                      cursor: 'pointer',
                      borderColor: active ? t.vars.palette.primary.main : undefined,
                      bgcolor: active ? t.vars.palette.agentic.primarySofter : undefined,
                      '&:hover': { borderColor: t.vars.palette.primary.main },
                    })}
                  >
                    <CardContent sx={{ p: 2 }}>
                      <Stack direction="row" alignItems="flex-start" spacing={1}>
                        <Box sx={{ flex: 1, minWidth: 0 }}>
                          <Typography variant="subtitle1" sx={{ fontWeight: 700 }} noWrap>
                            {crew.name}
                          </Typography>
                          <Typography variant="caption" sx={{ color: 'text.secondary' }} noWrap>
                            {crew.managerName ? `Managed by ${crew.managerName}` : 'No manager'}
                          </Typography>
                        </Box>
                        <CrewStatusChip status={crew.status} />
                      </Stack>

                      <Stack
                        direction="row"
                        alignItems="center"
                        spacing={1}
                        sx={{ mt: 1.5 }}
                      >
                        <AvatarGroup
                          max={4}
                          sx={{
                            '& .MuiAvatar-root': {
                              width: 26,
                              height: 26,
                              fontSize: '0.625rem',
                              fontWeight: 700,
                            },
                          }}
                        >
                          {crew.members.map((m) => (
                            <Tooltip key={m.agentId} title={`${m.name} — ${m.role}`}>
                              <Avatar
                                sx={{ background: 'linear-gradient(135deg,#6366F1,#8B5CF6)' }}
                              >
                                {m.name.slice(0, 2).toUpperCase()}
                              </Avatar>
                            </Tooltip>
                          ))}
                        </AvatarGroup>
                        <Box sx={{ flex: 1 }} />
                        <Chip
                          size="small"
                          variant="outlined"
                          label={crew.executionOrder}
                          sx={{ textTransform: 'capitalize' }}
                        />
                      </Stack>
                    </CardContent>
                  </Card>
                );
              })}
            </Stack>
          </Grid>

          {/* Selected crew detail */}
          <Grid size={{ xs: 12, lg: 8 }}>
            {selected && (
              <PanelCard
                title={selected.name}
                subtitle={selected.description || 'No description'}
                action={
                  <Stack direction="row" spacing={0.5}>
                    <Tooltip title="Pause">
                      <IconButton size="small" onClick={() => control('pause')}>
                        <PauseIcon fontSize="small" />
                      </IconButton>
                    </Tooltip>
                    <Tooltip title="Stop">
                      <IconButton size="small" onClick={() => control('stop')}>
                        <StopIcon fontSize="small" />
                      </IconButton>
                    </Tooltip>
                    <Tooltip title="Edit crew">
                      <IconButton size="small" onClick={() => openEdit(selected)}>
                        <EditIcon fontSize="small" />
                      </IconButton>
                    </Tooltip>
                    <Tooltip title="Delete crew">
                      <IconButton
                        size="small"
                        color="error"
                        onClick={() => setDeleting(selected)}
                      >
                        <DeleteIcon fontSize="small" />
                      </IconButton>
                    </Tooltip>
                  </Stack>
                }
              >
                <Stack spacing={2.5}>
                  <Stack direction="row" spacing={0.75} flexWrap="wrap" useFlexGap>
                    <CrewStatusChip status={selected.status} />
                    <Chip
                      size="small"
                      variant="outlined"
                      label={selected.executionOrder}
                      sx={{ textTransform: 'capitalize' }}
                    />
                    {selected.sharedMemory && (
                      <Chip
                        size="small"
                        variant="outlined"
                        color="info"
                        icon={<MemoryIcon />}
                        label="Shared memory"
                      />
                    )}
                    {selected.workflowBinding && (
                      <Chip
                        size="small"
                        variant="outlined"
                        color="secondary"
                        label={`⇢ ${selected.workflowBinding}`}
                      />
                    )}
                    <Chip
                      size="small"
                      variant="outlined"
                      label={`${selected.executions} runs`}
                    />
                  </Stack>

                  <Divider />

                  {/* Engine switch lives here, not buried in the edit dialog —
                      otherwise there is no way to tell CrewAI is even an option. */}
                  <Box>
                    <Stack direction="row" alignItems="center" spacing={1} sx={{ mb: 1 }}>
                      <Typography variant="subtitle2">Execution engine</Typography>
                      {switchingEngine && <CircularProgress size={13} />}
                    </Stack>
                    <ToggleButtonGroup
                      exclusive
                      size="small"
                      value={selected.engine}
                      onChange={(_, v) => v && switchEngine(selected, v as CrewEngine)}
                      disabled={switchingEngine || running}
                    >
                      {engines.map((e) => (
                        <ToggleButton
                          key={e.value}
                          value={e.value}
                          disabled={!e.available}
                          sx={{ textTransform: 'none', px: 2 }}
                        >
                          {e.label}
                        </ToggleButton>
                      ))}
                    </ToggleButtonGroup>
                    <Typography
                      variant="caption"
                      sx={{ color: 'text.secondary', display: 'block', mt: 0.75 }}
                    >
                      {engines.find((e) => e.value === selected.engine)?.detail ??
                        'Loading engines…'}
                    </Typography>
                    {selected.engine === 'crewai' && (
                      <Typography
                        variant="caption"
                        sx={{ color: 'warning.main', display: 'block', mt: 0.5 }}
                      >
                        CrewAI adds its own planning loop on top of each agent. On a local
                        model expect roughly 30s per member sequentially, and several
                        minutes in hierarchical mode — the manager costs an extra round per
                        task. The native runtime is ~4× faster and supports approval gates.
                      </Typography>
                    )}
                  </Box>

                  <Divider />

                  <CrewRunPanel
                    crew={selected}
                    running={running}
                    result={result}
                    onRun={execute}
                  />
                </Stack>
              </PanelCard>
            )}
          </Grid>
        </Grid>
      )}

      {/* Editor */}
      <Dialog
        open={editorOpen}
        onClose={saving ? undefined : () => setEditorOpen(false)}
        maxWidth="md"
        fullWidth
        slotProps={{ paper: { sx: { borderRadius: 3 } } }}
      >
        <DialogTitle component="div">
          <Typography variant="h6">{editingId ? 'Edit crew' : 'Create crew'}</Typography>
          <Typography variant="caption" sx={{ color: 'text.secondary' }}>
            Choose a manager, add members and set how they coordinate.
          </Typography>
        </DialogTitle>
        <Divider />
        <DialogContent>
          <Box sx={{ pt: 1 }}>
            <CrewBuilder value={form} agents={agents} onChange={setForm} />
          </Box>
        </DialogContent>
        <Divider />
        <DialogActions sx={{ px: 3, py: 2 }}>
          <Button variant="text" onClick={() => setEditorOpen(false)} disabled={saving}>
            Cancel
          </Button>
          <Button onClick={save} disabled={saving}>
            {editingId ? 'Save changes' : 'Create crew'}
          </Button>
        </DialogActions>
      </Dialog>

      <ConfirmDialog
        open={Boolean(deleting)}
        title="Delete crew"
        message={`Delete "${deleting?.name}"? The member agents themselves are not deleted.`}
        confirmLabel="Delete"
        destructive
        onCancel={() => setDeleting(null)}
        onConfirm={confirmDelete}
      />
    </Stack>
  );
}

export default function CrewPage() {
  return (
    <AppShell>
      <CrewContent />
    </AppShell>
  );
}
