'use client';

/**
 * CrewAI pillar — Task configuration (Sprint 22).
 *
 * A `CrewTask` is an optional, real, persisted override of what a crew
 * member is told to do — see the docstring on the backend `CrewTask` model.
 * When a member has no task here, both engines fall back to their original
 * brief-derived behaviour unchanged.
 */

import * as React from 'react';
import {
  Box,
  Button,
  Card,
  CardContent,
  Chip,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  Divider,
  IconButton,
  MenuItem,
  Stack,
  TextField,
  Tooltip,
  Typography,
} from '@mui/material';
import AddIcon from '@mui/icons-material/Add';
import AssignmentIcon from '@mui/icons-material/Assignment';
import DeleteIcon from '@mui/icons-material/DeleteOutline';
import EditIcon from '@mui/icons-material/EditOutlined';
import { motion } from 'framer-motion';
import { useSnackbar } from 'notistack';

import ConfirmDialog from '@/components/common/ConfirmDialog';
import { EmptyState } from '@/components/common/StateViews';
import type { UseCrewAiResult } from '@/hooks/useCrewAi';
import type { CrewAiTask, CrewAiTaskPayload } from '@/types/crewai';

const EMPTY_TASK: CrewAiTaskPayload = { name: '', agentId: null, description: '', expectedOutput: '', position: 0 };

export default function CrewAiTasks({ crewAi }: { crewAi: UseCrewAiResult }) {
  const { enqueueSnackbar } = useSnackbar();
  const { crews, selectedCrewId, selectCrew, tasks, loadingTasks, refreshTasks, createTask, updateTask, deleteTask } = crewAi;
  const selectedCrew = crews.find((c) => c.crewId === selectedCrewId) ?? null;

  const [editorOpen, setEditorOpen] = React.useState(false);
  const [form, setForm] = React.useState<CrewAiTaskPayload>(EMPTY_TASK);
  const [editing, setEditing] = React.useState<CrewAiTask | null>(null);
  const [saving, setSaving] = React.useState(false);
  const [deleting, setDeleting] = React.useState<CrewAiTask | null>(null);

  React.useEffect(() => {
    if (selectedCrewId) void refreshTasks(selectedCrewId);
  }, [selectedCrewId, refreshTasks]);

  const openCreate = () => {
    setForm({ ...EMPTY_TASK, position: tasks.length });
    setEditing(null);
    setEditorOpen(true);
  };

  const openEdit = (task: CrewAiTask) => {
    setForm({ name: task.name, agentId: task.agentId, description: task.description, expectedOutput: task.expectedOutput, position: task.position });
    setEditing(task);
    setEditorOpen(true);
  };

  const save = async () => {
    if (!selectedCrew) return;
    if (form.name.trim().length < 2) {
      enqueueSnackbar('Task name must be at least 2 characters', { variant: 'warning' });
      return;
    }
    setSaving(true);
    try {
      if (editing) await updateTask(editing.taskId, form);
      else await createTask(selectedCrew.crewId, form);
      enqueueSnackbar(`${form.name} saved`, { variant: 'success' });
      setEditorOpen(false);
    } catch (err) {
      enqueueSnackbar(err instanceof Error ? err.message : 'Save failed', { variant: 'error' });
    } finally {
      setSaving(false);
    }
  };

  const confirmDelete = async () => {
    if (!deleting || !selectedCrew) return;
    try {
      await deleteTask(deleting.taskId, selectedCrew.crewId);
      enqueueSnackbar(`${deleting.name} deleted`, { variant: 'success' });
      setDeleting(null);
    } catch (err) {
      enqueueSnackbar(err instanceof Error ? err.message : 'Delete failed', { variant: 'error' });
    }
  };

  if (crews.length === 0) {
    return (
      <Card>
        <CardContent>
          <EmptyState icon={AssignmentIcon} title="No crews yet" description="Create a crew first, then configure its tasks here." dense />
        </CardContent>
      </Card>
    );
  }

  return (
    <Stack spacing={2.5}>
      <Stack direction="row" spacing={2} alignItems="center" flexWrap="wrap" useFlexGap>
        <TextField select size="small" label="Crew" value={selectedCrewId ?? ''} onChange={(e) => selectCrew(e.target.value)} sx={{ minWidth: 240 }}>
          {crews.map((c) => (
            <MenuItem key={c.crewId} value={c.crewId}>
              {c.name}
            </MenuItem>
          ))}
        </TextField>
        <Box sx={{ flex: 1 }} />
        <Button startIcon={<AddIcon />} size="small" onClick={openCreate} disabled={!selectedCrew || selectedCrew.members.length === 0}>
          New task
        </Button>
      </Stack>

      {selectedCrew && selectedCrew.members.length === 0 && (
        <Typography variant="caption" sx={{ color: 'text.secondary' }}>
          Add members to this crew before configuring tasks for them.
        </Typography>
      )}

      {!loadingTasks && tasks.length === 0 ? (
        <Card>
          <CardContent>
            <EmptyState
              icon={AssignmentIcon}
              title="No task templates yet"
              description="Without one, this crew's members work from the brief typed at run time — exactly as before. A task here overrides that per member."
              dense
            />
          </CardContent>
        </Card>
      ) : (
        <Stack spacing={1.25}>
          {tasks.map((task, i) => {
            const member = selectedCrew?.members.find((m) => m.agentId === task.agentId);
            return (
              <Card key={task.taskId} component={motion.div} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: i * 0.05 }} variant="outlined">
                <CardContent>
                  <Stack direction="row" justifyContent="space-between" alignItems="flex-start" spacing={1}>
                    <Box sx={{ minWidth: 0, flex: 1 }}>
                      <Stack direction="row" spacing={1} alignItems="center">
                        <Chip size="small" label={task.position + 1} color="primary" sx={{ fontWeight: 700 }} />
                        <Typography variant="subtitle2">{task.name}</Typography>
                        <Chip size="small" variant="outlined" label={task.agentName ?? member?.name ?? 'Unassigned'} />
                      </Stack>
                      {task.description && (
                        <Typography variant="body2" sx={{ color: 'text.secondary', mt: 0.75 }}>
                          {task.description}
                        </Typography>
                      )}
                      {task.expectedOutput && (
                        <Typography variant="caption" sx={{ color: 'text.disabled', display: 'block', mt: 0.5 }}>
                          Expected: {task.expectedOutput}
                        </Typography>
                      )}
                    </Box>
                    <Stack direction="row" spacing={0.5}>
                      <Tooltip title="Edit">
                        <IconButton size="small" onClick={() => openEdit(task)}>
                          <EditIcon fontSize="small" />
                        </IconButton>
                      </Tooltip>
                      <Tooltip title="Delete">
                        <IconButton size="small" color="error" onClick={() => setDeleting(task)}>
                          <DeleteIcon fontSize="small" />
                        </IconButton>
                      </Tooltip>
                    </Stack>
                  </Stack>
                </CardContent>
              </Card>
            );
          })}
        </Stack>
      )}

      <Dialog open={editorOpen} onClose={saving ? undefined : () => setEditorOpen(false)} maxWidth="sm" fullWidth>
        <DialogTitle>{editing ? 'Edit task' : 'New task'}</DialogTitle>
        <Divider />
        <DialogContent>
          <Stack spacing={2} sx={{ pt: 1 }}>
            <TextField label="Task name" fullWidth value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
            <TextField select label="Assigned agent" fullWidth value={form.agentId ?? ''} onChange={(e) => setForm({ ...form, agentId: e.target.value || null })}>
              <MenuItem value="">
                <em>Unassigned</em>
              </MenuItem>
              {selectedCrew?.members.map((m) => (
                <MenuItem key={m.agentId} value={m.agentId}>
                  {m.name} — {m.role}
                </MenuItem>
              ))}
            </TextField>
            <TextField
              label="Description"
              fullWidth
              multiline
              rows={3}
              value={form.description}
              onChange={(e) => setForm({ ...form, description: e.target.value })}
              helperText="What this member should do — the run-time brief is still appended as context."
            />
            <TextField
              label="Expected output"
              fullWidth
              multiline
              rows={2}
              value={form.expectedOutput}
              onChange={(e) => setForm({ ...form, expectedOutput: e.target.value })}
              helperText="What a good result from this task looks like."
            />
          </Stack>
        </DialogContent>
        <Divider />
        <DialogActions sx={{ px: 3, py: 2 }}>
          <Button variant="text" onClick={() => setEditorOpen(false)} disabled={saving}>
            Cancel
          </Button>
          <Button onClick={save} disabled={saving}>
            Save
          </Button>
        </DialogActions>
      </Dialog>

      <ConfirmDialog
        open={Boolean(deleting)}
        title="Delete task"
        message={`Delete "${deleting?.name}"? This member falls back to the run-time brief alone.`}
        confirmLabel="Delete"
        destructive
        onCancel={() => setDeleting(null)}
        onConfirm={confirmDelete}
      />
    </Stack>
  );
}
