'use client';

/**
 * CrewAI pillar — Crews tab (Sprint 22).
 *
 * Absorbs the pre-existing `/crew` page's list + detail + builder UI as one
 * embeddable panel (same "move it into a tab, don't delete it" precedent as
 * Sprint 19's marketplace page) — `CrewBuilder`/`CrewRunPanel` are reused
 * as-is, not copied. `/crew` itself keeps working unchanged for anyone who
 * has it bookmarked; this is the same real data through the same `crewApi`.
 */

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
import PanelCard from '@/components/common/PanelCard';
import { CrewStatusChip } from '@/components/common/RuntimeChips';
import { EmptyState } from '@/components/common/StateViews';
import CrewBuilder from '@/components/crew/CrewBuilder';
import CrewRunPanel from '@/components/crew/CrewRunPanel';
import type { UseCrewAiResult } from '@/hooks/useCrewAi';
import type { Crew, CrewEngine, CrewFormData } from '@/types/agent';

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

export default function CrewAiCrews({ crewAi }: { crewAi: UseCrewAiResult }) {
  const { enqueueSnackbar } = useSnackbar();
  const { crews, agents, engines, selectedCrew, selectCrew, running, lastResult, executeCrew, clearResult } = crewAi;

  const [editorOpen, setEditorOpen] = React.useState(false);
  const [form, setForm] = React.useState<CrewFormData>(EMPTY_FORM);
  const [editingId, setEditingId] = React.useState<string | null>(null);
  const [saving, setSaving] = React.useState(false);
  const [deleting, setDeleting] = React.useState<Crew | null>(null);
  const [switchingEngine, setSwitchingEngine] = React.useState(false);

  const switchEngine = async (crew: Crew, engine: CrewEngine) => {
    if (crew.engine === engine) return;
    setSwitchingEngine(true);
    try {
      await crewAi.updateCrew(crew.crewId, { ...toForm(crew), engine });
      enqueueSnackbar(engine === 'crewai' ? 'Now running on the real CrewAI library' : 'Switched back to the native runtime', { variant: 'success' });
      clearResult();
    } catch (err) {
      enqueueSnackbar(err instanceof Error ? err.message : 'Could not switch engine', { variant: 'error' });
    } finally {
      setSwitchingEngine(false);
    }
  };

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
      const saved = editingId ? await crewAi.updateCrew(editingId, form) : await crewAi.createCrew(form);
      enqueueSnackbar(`${saved.name} ${editingId ? 'updated' : 'created'}`, { variant: 'success' });
      setEditorOpen(false);
      selectCrew(saved.crewId);
    } catch (err) {
      enqueueSnackbar(err instanceof Error ? err.message : 'Save failed', { variant: 'error' });
    } finally {
      setSaving(false);
    }
  };

  const execute = async (brief: string) => {
    if (!selectedCrew) return;
    try {
      const res = await executeCrew(selectedCrew.crewId, brief);
      enqueueSnackbar(res.success ? `${selectedCrew.name} completed` : `${selectedCrew.name} finished with errors`, {
        variant: res.success ? 'success' : 'warning',
      });
    } catch (err) {
      enqueueSnackbar(err instanceof Error ? err.message : 'Crew run failed', { variant: 'error' });
    }
  };

  const control = async (action: 'pause' | 'stop') => {
    if (!selectedCrew) return;
    try {
      await (action === 'pause' ? crewAi.pauseCrew : crewAi.stopCrew)(selectedCrew.crewId);
      enqueueSnackbar(`${selectedCrew.name} ${action === 'pause' ? 'paused' : 'stopped'}`, { variant: 'info' });
    } catch (err) {
      enqueueSnackbar(err instanceof Error ? err.message : 'Action failed', { variant: 'error' });
    }
  };

  const confirmDelete = async () => {
    if (!deleting) return;
    try {
      await crewAi.deleteCrew(deleting.crewId);
      enqueueSnackbar(`${deleting.name} deleted`, { variant: 'success' });
      setDeleting(null);
    } catch (err) {
      enqueueSnackbar(err instanceof Error ? err.message : 'Delete failed', { variant: 'error' });
    }
  };

  return (
    <Stack spacing={3}>
      <Stack direction="row" justifyContent="flex-end">
        <Button startIcon={<AddIcon />} onClick={openCreate}>
          New crew
        </Button>
      </Stack>

      {crews.length === 0 ? (
        <Card>
          <CardContent>
            <EmptyState icon={HubIcon} title="No crews yet" description="A crew coordinates several agents toward one objective." action={{ label: 'Create crew', onClick: openCreate }} />
          </CardContent>
        </Card>
      ) : (
        <Grid container spacing={2.5}>
          <Grid size={{ xs: 12, lg: 4 }}>
            <Stack spacing={1.5}>
              {crews.map((crew, i) => {
                const active = crew.crewId === selectedCrew?.crewId;
                return (
                  <Card
                    key={crew.crewId}
                    component={motion.div}
                    initial={{ opacity: 0, x: -12 }}
                    animate={{ opacity: 1, x: 0 }}
                    transition={{ duration: 0.35, delay: i * 0.07 }}
                    onClick={() => {
                      selectCrew(crew.crewId);
                      clearResult();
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

                      <Stack direction="row" alignItems="center" spacing={1} sx={{ mt: 1.5 }}>
                        <AvatarGroup max={4} sx={{ '& .MuiAvatar-root': { width: 26, height: 26, fontSize: '0.625rem', fontWeight: 700 } }}>
                          {crew.members.map((m) => (
                            <Tooltip key={m.agentId} title={`${m.name} — ${m.role}`}>
                              <Avatar sx={{ background: 'linear-gradient(135deg,#6366F1,#8B5CF6)' }}>{m.name.slice(0, 2).toUpperCase()}</Avatar>
                            </Tooltip>
                          ))}
                        </AvatarGroup>
                        <Box sx={{ flex: 1 }} />
                        <Chip size="small" variant="outlined" label={crew.executionOrder} sx={{ textTransform: 'capitalize' }} />
                      </Stack>
                    </CardContent>
                  </Card>
                );
              })}
            </Stack>
          </Grid>

          <Grid size={{ xs: 12, lg: 8 }}>
            {selectedCrew && (
              <PanelCard
                title={selectedCrew.name}
                subtitle={selectedCrew.description || 'No description'}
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
                      <IconButton size="small" onClick={() => openEdit(selectedCrew)}>
                        <EditIcon fontSize="small" />
                      </IconButton>
                    </Tooltip>
                    <Tooltip title="Delete crew">
                      <IconButton size="small" color="error" onClick={() => setDeleting(selectedCrew)}>
                        <DeleteIcon fontSize="small" />
                      </IconButton>
                    </Tooltip>
                  </Stack>
                }
              >
                <Stack spacing={2.5}>
                  <Stack direction="row" spacing={0.75} flexWrap="wrap" useFlexGap>
                    <CrewStatusChip status={selectedCrew.status} />
                    <Chip size="small" variant="outlined" label={selectedCrew.executionOrder} sx={{ textTransform: 'capitalize' }} />
                    {selectedCrew.sharedMemory && <Chip size="small" variant="outlined" color="info" icon={<MemoryIcon />} label="Shared memory" />}
                    {selectedCrew.workflowBinding && <Chip size="small" variant="outlined" color="secondary" label={`⇢ ${selectedCrew.workflowBinding}`} />}
                    <Chip size="small" variant="outlined" label={`${selectedCrew.executions} runs`} />
                  </Stack>

                  <Divider />

                  <Box>
                    <Stack direction="row" alignItems="center" spacing={1} sx={{ mb: 1 }}>
                      <Typography variant="subtitle2">Execution engine</Typography>
                      {switchingEngine && <CircularProgress size={13} />}
                    </Stack>
                    <ToggleButtonGroup
                      exclusive
                      size="small"
                      value={selectedCrew.engine}
                      onChange={(_, v) => v && switchEngine(selectedCrew, v as CrewEngine)}
                      disabled={switchingEngine || running}
                    >
                      {engines.map((e) => (
                        <ToggleButton key={e.value} value={e.value} disabled={!e.available} sx={{ textTransform: 'none', px: 2 }}>
                          {e.label}
                        </ToggleButton>
                      ))}
                    </ToggleButtonGroup>
                    <Typography variant="caption" sx={{ color: 'text.secondary', display: 'block', mt: 0.75 }}>
                      {engines.find((e) => e.value === selectedCrew.engine)?.detail ?? 'Loading engines…'}
                    </Typography>
                  </Box>

                  <Divider />

                  <CrewRunPanel crew={selectedCrew} running={running} result={lastResult} onRun={execute} />
                </Stack>
              </PanelCard>
            )}
          </Grid>
        </Grid>
      )}

      <Dialog open={editorOpen} onClose={saving ? undefined : () => setEditorOpen(false)} maxWidth="md" fullWidth slotProps={{ paper: { sx: { borderRadius: 3 } } }}>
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
