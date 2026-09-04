'use client';

/**
 * DSPy pillar — Programs tab (Sprint 23).
 *
 * The program authoring surface: rich cards over real `DspyProgram` rows,
 * and a create/edit dialog that builds a real `DspySignature` (typed
 * input/output fields + instructions) alongside the module/LM configuration
 * — the actual contract `dspy_runner/runner.py` compiles into a live
 * `dspy.Signature` subclass, not a cosmetic label.
 */

import * as React from 'react';
import {
  Autocomplete,
  Box,
  Button,
  Card,
  CardActionArea,
  CardContent,
  Chip,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  Divider,
  Grid,
  IconButton,
  MenuItem,
  Slider,
  Stack,
  TextField,
  Tooltip,
  Typography,
} from '@mui/material';
import AddIcon from '@mui/icons-material/Add';
import DeleteIcon from '@mui/icons-material/DeleteOutline';
import EditIcon from '@mui/icons-material/EditOutlined';
import EmojiEventsIcon from '@mui/icons-material/EmojiEvents';
import PsychologyAltIcon from '@mui/icons-material/PsychologyAlt';
import ArrowForwardIcon from '@mui/icons-material/ArrowForward';
import { motion, AnimatePresence } from 'framer-motion';
import { useSnackbar } from 'notistack';

import ConfirmDialog from '@/components/common/ConfirmDialog';
import { EmptyState } from '@/components/common/StateViews';
import type { UseDspyResult } from '@/hooks/useDspy';
import type { DspyFieldSpec, DspyFieldType, DspyModuleType, DspyProgram, DspyProgramPayload } from '@/types/dspy';

const MODULE_TYPES: { value: DspyModuleType; label: string; hint: string }[] = [
  { value: 'Predict', label: 'Predict', hint: 'Single direct call — fastest, no reasoning trace' },
  { value: 'ChainOfThought', label: 'Chain of Thought', hint: 'Reasons step by step before answering' },
  { value: 'ReAct', label: 'ReAct', hint: 'Interleaves reasoning with tool calls' },
  { value: 'ProgramOfThought', label: 'Program of Thought', hint: 'Writes and executes code to derive the answer' },
];

const FIELD_TYPES: DspyFieldType[] = ['str', 'int', 'float', 'bool', 'list', 'dict'];
const MODEL_OPTIONS = ['qwen2.5:7b', 'qwen2.5:1.5b', 'qwen2.5:0.5b'];

const EMPTY_FIELD = (): DspyFieldSpec => ({ name: '', description: '', type: 'str' });

const EMPTY_FORM: DspyProgramPayload = {
  name: '',
  description: '',
  moduleType: 'Predict',
  llmProvider: 'ollama',
  llmModel: 'qwen2.5:7b',
  temperature: 0,
  maxTokens: 1024,
  signature: { name: '', instructions: '', inputFields: [EMPTY_FIELD()], outputFields: [EMPTY_FIELD()] },
};

function toForm(program: DspyProgram): DspyProgramPayload {
  return {
    name: program.name,
    description: program.description,
    moduleType: program.moduleType,
    llmProvider: program.llmProvider,
    llmModel: program.llmModel,
    temperature: program.temperature,
    maxTokens: program.maxTokens,
    signature: {
      name: program.signature.name,
      instructions: program.signature.instructions,
      inputFields: program.signature.inputFields.length ? program.signature.inputFields : [EMPTY_FIELD()],
      outputFields: program.signature.outputFields.length ? program.signature.outputFields : [EMPTY_FIELD()],
    },
  };
}

function FieldListEditor({
  label,
  fields,
  onChange,
}: {
  label: string;
  fields: DspyFieldSpec[];
  onChange: (fields: DspyFieldSpec[]) => void;
}) {
  const update = (index: number, patch: Partial<DspyFieldSpec>) => {
    onChange(fields.map((f, i) => (i === index ? { ...f, ...patch } : f)));
  };
  const remove = (index: number) => onChange(fields.filter((_, i) => i !== index));
  const add = () => onChange([...fields, EMPTY_FIELD()]);

  return (
    <Stack spacing={1}>
      <Stack direction="row" justifyContent="space-between" alignItems="center">
        <Typography variant="subtitle2" sx={{ fontWeight: 700 }}>
          {label}
        </Typography>
        <Button size="small" startIcon={<AddIcon />} onClick={add}>
          Add field
        </Button>
      </Stack>
      <Stack spacing={1}>
        {fields.map((field, index) => (
          <Stack key={index} direction="row" spacing={1} alignItems="center">
            <TextField size="small" label="name" value={field.name} onChange={(e) => update(index, { name: e.target.value })} sx={{ flex: 1.1 }} />
            <TextField size="small" label="description" value={field.description} onChange={(e) => update(index, { description: e.target.value })} sx={{ flex: 2 }} />
            <TextField size="small" select label="type" value={field.type} onChange={(e) => update(index, { type: e.target.value as DspyFieldType })} sx={{ width: 96 }}>
              {FIELD_TYPES.map((t) => (
                <MenuItem key={t} value={t}>
                  {t}
                </MenuItem>
              ))}
            </TextField>
            <IconButton size="small" onClick={() => remove(index)} disabled={fields.length <= 1}>
              <DeleteIcon fontSize="small" />
            </IconButton>
          </Stack>
        ))}
      </Stack>
    </Stack>
  );
}

function ProgramDialog({
  open,
  editing,
  initial,
  onClose,
  onSave,
}: {
  open: boolean;
  editing: boolean;
  initial: DspyProgramPayload;
  onClose: () => void;
  onSave: (data: DspyProgramPayload) => Promise<void>;
}) {
  const [form, setForm] = React.useState<DspyProgramPayload>(initial);
  const [saving, setSaving] = React.useState(false);
  const { enqueueSnackbar } = useSnackbar();

  React.useEffect(() => setForm(initial), [initial, open]);

  const save = async () => {
    if (form.name.trim().length < 2) {
      enqueueSnackbar('Program name must be at least 2 characters', { variant: 'warning' });
      return;
    }
    const cleanIn = form.signature.inputFields.filter((f) => f.name.trim());
    const cleanOut = form.signature.outputFields.filter((f) => f.name.trim());
    if (!cleanIn.length || !cleanOut.length) {
      enqueueSnackbar('At least one input and one output field are required', { variant: 'warning' });
      return;
    }
    setSaving(true);
    try {
      await onSave({ ...form, signature: { ...form.signature, name: form.signature.name || form.name, inputFields: cleanIn, outputFields: cleanOut } });
      onClose();
    } catch (err) {
      enqueueSnackbar(err instanceof Error ? err.message : 'Could not save the program', { variant: 'error' });
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open={open} onClose={onClose} maxWidth="md" fullWidth>
      <DialogTitle>{editing ? 'Edit DSPy Program' : 'New DSPy Program'}</DialogTitle>
      <DialogContent>
        <Stack spacing={2.5} sx={{ pt: 1 }}>
          <Stack direction={{ xs: 'column', sm: 'row' }} spacing={2}>
            <TextField label="Program name" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} fullWidth autoFocus />
            <TextField select label="Module" value={form.moduleType} onChange={(e) => setForm({ ...form, moduleType: e.target.value as DspyModuleType })} sx={{ minWidth: 220 }}>
              {MODULE_TYPES.map((m) => (
                <MenuItem key={m.value} value={m.value}>
                  <Stack>
                    <Typography variant="body2">{m.label}</Typography>
                    <Typography variant="caption" color="text.secondary">
                      {m.hint}
                    </Typography>
                  </Stack>
                </MenuItem>
              ))}
            </TextField>
          </Stack>

          <TextField label="Description" value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} fullWidth multiline minRows={2} />

          <Divider textAlign="left">
            <Chip size="small" label="Signature" icon={<PsychologyAltIcon fontSize="small" />} />
          </Divider>

          <TextField
            label="Instructions (signature docstring)"
            value={form.signature.instructions}
            onChange={(e) => setForm({ ...form, signature: { ...form.signature, instructions: e.target.value } })}
            fullWidth
            multiline
            minRows={2}
            helperText="The task description the LM sees — becomes the real dspy.Signature's docstring."
          />

          <FieldListEditor label="Input fields" fields={form.signature.inputFields} onChange={(inputFields) => setForm({ ...form, signature: { ...form.signature, inputFields } })} />
          <FieldListEditor label="Output fields" fields={form.signature.outputFields} onChange={(outputFields) => setForm({ ...form, signature: { ...form.signature, outputFields } })} />

          <Divider textAlign="left">
            <Chip size="small" label="Language model" />
          </Divider>

          <Stack direction={{ xs: 'column', sm: 'row' }} spacing={2}>
            <Autocomplete
              freeSolo
              options={MODEL_OPTIONS}
              value={form.llmModel}
              onInputChange={(_, value) => setForm({ ...form, llmModel: value })}
              renderInput={(params) => <TextField {...params} label="Ollama model" />}
              sx={{ flex: 1 }}
            />
            <TextField label="Max tokens" type="number" value={form.maxTokens} onChange={(e) => setForm({ ...form, maxTokens: Number(e.target.value) || 1024 })} sx={{ width: 160 }} />
          </Stack>
          <Box sx={{ px: 1 }}>
            <Typography variant="caption" color="text.secondary">
              Temperature: {form.temperature.toFixed(1)}
            </Typography>
            <Slider size="small" min={0} max={2} step={0.1} value={form.temperature} onChange={(_, v) => setForm({ ...form, temperature: v as number })} />
          </Box>
        </Stack>
      </DialogContent>
      <DialogActions sx={{ px: 3, pb: 2.5 }}>
        <Button onClick={onClose} disabled={saving}>
          Cancel
        </Button>
        <Button variant="contained" onClick={save} disabled={saving}>
          {editing ? 'Save Changes' : 'Create Program'}
        </Button>
      </DialogActions>
    </Dialog>
  );
}

const MODULE_COLOR: Record<DspyModuleType, 'primary' | 'secondary' | 'warning' | 'info'> = {
  Predict: 'primary',
  ChainOfThought: 'secondary',
  ReAct: 'warning',
  ProgramOfThought: 'info',
};

export default function DspyPrograms({ dspy }: { dspy: UseDspyResult }) {
  const { enqueueSnackbar } = useSnackbar();
  const { programs, selectedProgramId, selectProgram, createProgram, updateProgram, deleteProgram } = dspy;

  const [dialogOpen, setDialogOpen] = React.useState(false);
  const [editingProgram, setEditingProgram] = React.useState<DspyProgram | null>(null);
  const [deleting, setDeleting] = React.useState<DspyProgram | null>(null);

  const openCreate = () => {
    setEditingProgram(null);
    setDialogOpen(true);
  };
  const openEdit = (program: DspyProgram) => {
    setEditingProgram(program);
    setDialogOpen(true);
  };

  const handleSave = async (data: DspyProgramPayload) => {
    if (editingProgram) {
      await updateProgram(editingProgram.programId, data);
      enqueueSnackbar('Program updated', { variant: 'success' });
    } else {
      await createProgram(data);
      enqueueSnackbar('Program created', { variant: 'success' });
    }
  };

  const handleDelete = async () => {
    if (!deleting) return;
    await deleteProgram(deleting.programId);
    enqueueSnackbar('Program deleted', { variant: 'success' });
    setDeleting(null);
  };

  return (
    <Stack spacing={2.5}>
      <Stack direction="row" justifyContent="space-between" alignItems="center">
        <Typography variant="body2" color="text.secondary">
          {programs.length} program{programs.length === 1 ? '' : 's'} — click a card to open it in the Console
        </Typography>
        <Button variant="contained" startIcon={<AddIcon />} onClick={openCreate}>
          New Program
        </Button>
      </Stack>

      {programs.length === 0 ? (
        <EmptyState icon={PsychologyAltIcon} title="No DSPy programs yet" description="Create your first program — a signature, a module and an LM — to start executing real DSPy pipelines." action={{ label: 'New Program', onClick: openCreate }} />
      ) : (
        <Grid container spacing={2}>
          <AnimatePresence>
            {programs.map((program, i) => (
              <Grid key={program.programId} size={{ xs: 12, sm: 6, lg: 4 }} component={motion.div} layout initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, scale: 0.95 }} transition={{ duration: 0.28, delay: i * 0.03 }}>
                <Card variant="outlined" sx={(t) => ({ height: '100%', borderColor: program.programId === selectedProgramId ? t.vars.palette.primary.main : t.vars.palette.divider, boxShadow: program.programId === selectedProgramId ? `0 0 0 1px ${t.vars.palette.primary.main}` : 'none', transition: 'all 160ms ease' })}>
                  <CardActionArea onClick={() => selectProgram(program.programId)} sx={{ height: '100%', alignItems: 'stretch' }}>
                    <CardContent sx={{ height: '100%', display: 'flex', flexDirection: 'column', gap: 1 }}>
                      <Stack direction="row" justifyContent="space-between" alignItems="flex-start">
                        <Typography variant="subtitle1" sx={{ fontWeight: 700 }} noWrap title={program.name}>
                          {program.name}
                        </Typography>
                        <Chip size="small" label={`v${program.version}`} variant="outlined" />
                      </Stack>
                      <Typography variant="body2" color="text.secondary" sx={{ minHeight: 40, display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical', overflow: 'hidden' }}>
                        {program.description || 'No description'}
                      </Typography>

                      <Stack direction="row" spacing={0.75} flexWrap="wrap" useFlexGap>
                        <Chip size="small" color={MODULE_COLOR[program.moduleType]} label={program.moduleType} />
                        <Chip size="small" variant="outlined" label={program.llmModel} />
                        <Chip size="small" variant="outlined" color={program.status === 'Failed' ? 'error' : program.status === 'Ready' ? 'success' : 'default'} label={program.status} />
                      </Stack>

                      <Divider sx={{ my: 0.5 }} />

                      <Stack direction="row" spacing={1} alignItems="center" flexWrap="wrap" useFlexGap sx={{ mb: 0.5 }}>
                        {program.signature.inputFields.slice(0, 3).map((f) => (
                          <Chip key={f.name} size="small" variant="outlined" label={f.name} sx={{ fontFamily: 'monospace', fontSize: 11 }} />
                        ))}
                        <ArrowForwardIcon sx={{ fontSize: 14, color: 'text.disabled' }} />
                        {program.signature.outputFields.slice(0, 3).map((f) => (
                          <Chip key={f.name} size="small" color="primary" variant="outlined" label={f.name} sx={{ fontFamily: 'monospace', fontSize: 11 }} />
                        ))}
                      </Stack>

                      <Stack direction="row" justifyContent="space-between" alignItems="center" sx={{ mt: 'auto', pt: 1 }}>
                        <Stack direction="row" spacing={1.5}>
                          <Typography variant="caption" color="text.secondary">
                            {program.executions} run{program.executions === 1 ? '' : 's'}
                          </Typography>
                          <Typography variant="caption" color="text.secondary">
                            {program.successRate.toFixed(0)}% success
                          </Typography>
                        </Stack>
                        {program.bestScore != null && (
                          <Tooltip title="Best evaluation score after optimization">
                            <Chip size="small" icon={<EmojiEventsIcon sx={{ fontSize: 14 }} />} label={program.bestScore.toFixed(0)} color="secondary" variant="outlined" />
                          </Tooltip>
                        )}
                      </Stack>
                    </CardContent>
                  </CardActionArea>
                  <Stack direction="row" justifyContent="flex-end" spacing={0.5} sx={{ px: 1, pb: 1 }}>
                    <Tooltip title="Edit">
                      <IconButton size="small" onClick={() => openEdit(program)}>
                        <EditIcon fontSize="small" />
                      </IconButton>
                    </Tooltip>
                    <Tooltip title="Delete">
                      <IconButton size="small" onClick={() => setDeleting(program)}>
                        <DeleteIcon fontSize="small" />
                      </IconButton>
                    </Tooltip>
                  </Stack>
                </Card>
              </Grid>
            ))}
          </AnimatePresence>
        </Grid>
      )}

      <ProgramDialog open={dialogOpen} editing={!!editingProgram} initial={editingProgram ? toForm(editingProgram) : EMPTY_FORM} onClose={() => setDialogOpen(false)} onSave={handleSave} />

      <ConfirmDialog
        open={!!deleting}
        title="Delete program?"
        message={`This permanently deletes "${deleting?.name}", its signature, and every execution/evaluation/optimization run recorded against it.`}
        confirmLabel="Delete"
        destructive
        onCancel={() => setDeleting(null)}
        onConfirm={handleDelete}
      />
    </Stack>
  );
}
