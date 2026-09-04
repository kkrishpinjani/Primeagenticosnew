'use client';

/**
 * DSPy pillar — Datasets tab (Sprint 23).
 *
 * Real labelled example sets, handed verbatim to the sidecar and turned into
 * real `dspy.Example` rows for evaluation/optimization (see
 * `dspy_runner/runner.py::to_example`) — examples are edited as JSON here
 * rather than a bespoke key/value grid, since `inputs`/`outputs` are
 * arbitrary-shaped dicts the signature defines, not a fixed schema.
 */

import * as React from 'react';
import {
  Button,
  Card,
  CardContent,
  Chip,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  Grid,
  IconButton,
  MenuItem,
  Stack,
  TextField,
  Tooltip,
  Typography,
} from '@mui/material';
import AddIcon from '@mui/icons-material/Add';
import DatasetIcon from '@mui/icons-material/Dataset';
import DeleteIcon from '@mui/icons-material/DeleteOutline';
import EditIcon from '@mui/icons-material/EditOutlined';
import { motion } from 'framer-motion';
import { useSnackbar } from 'notistack';

import ConfirmDialog from '@/components/common/ConfirmDialog';
import { EmptyState } from '@/components/common/StateViews';
import type { UseDspyResult } from '@/hooks/useDspy';
import type { DspyDataset, DspyDatasetKind, DspyDatasetPayload } from '@/types/dspy';

const KIND_COLOR: Record<DspyDatasetKind, 'primary' | 'secondary' | 'warning'> = {
  train: 'primary',
  dev: 'secondary',
  test: 'warning',
};

const SAMPLE_JSON = `[
  { "inputs": { "question": "What is the capital of France?" }, "outputs": { "answer": "Paris" } }
]`;

function toForm(dataset: DspyDataset): { name: string; description: string; kind: DspyDatasetKind; examplesJson: string } {
  return {
    name: dataset.name,
    description: dataset.description,
    kind: dataset.kind,
    examplesJson: JSON.stringify(dataset.examples, null, 2),
  };
}

function DatasetDialog({
  open,
  editing,
  initial,
  onClose,
  onSave,
}: {
  open: boolean;
  editing: boolean;
  initial: { name: string; description: string; kind: DspyDatasetKind; examplesJson: string };
  onClose: () => void;
  onSave: (data: DspyDatasetPayload) => Promise<void>;
}) {
  const [form, setForm] = React.useState(initial);
  const [saving, setSaving] = React.useState(false);
  const [jsonError, setJsonError] = React.useState<string | null>(null);
  const { enqueueSnackbar } = useSnackbar();

  React.useEffect(() => {
    setForm(initial);
    setJsonError(null);
  }, [initial, open]);

  const save = async () => {
    if (form.name.trim().length < 2) {
      enqueueSnackbar('Dataset name must be at least 2 characters', { variant: 'warning' });
      return;
    }
    let examples: DspyDatasetPayload['examples'];
    try {
      const parsed = JSON.parse(form.examplesJson);
      if (!Array.isArray(parsed)) throw new Error('Examples must be a JSON array');
      examples = parsed.map((row: { inputs?: Record<string, unknown>; outputs?: Record<string, unknown> }) => ({
        inputs: row.inputs ?? {},
        outputs: row.outputs ?? {},
      }));
    } catch (err) {
      setJsonError(err instanceof Error ? err.message : 'Invalid JSON');
      return;
    }
    setJsonError(null);
    setSaving(true);
    try {
      await onSave({ name: form.name, description: form.description, kind: form.kind, examples });
      onClose();
    } catch (err) {
      enqueueSnackbar(err instanceof Error ? err.message : 'Could not save the dataset', { variant: 'error' });
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open={open} onClose={onClose} maxWidth="sm" fullWidth>
      <DialogTitle>{editing ? 'Edit Dataset' : 'New Dataset'}</DialogTitle>
      <DialogContent>
        <Stack spacing={2} sx={{ pt: 1 }}>
          <Stack direction={{ xs: 'column', sm: 'row' }} spacing={2}>
            <TextField label="Dataset name" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} fullWidth autoFocus />
            <TextField select label="Kind" value={form.kind} onChange={(e) => setForm({ ...form, kind: e.target.value as DspyDatasetKind })} sx={{ width: 140 }}>
              <MenuItem value="train">train</MenuItem>
              <MenuItem value="dev">dev</MenuItem>
              <MenuItem value="test">test</MenuItem>
            </TextField>
          </Stack>
          <TextField label="Description" value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} fullWidth />
          <TextField
            label="Examples (JSON array of { inputs, outputs })"
            value={form.examplesJson}
            onChange={(e) => setForm({ ...form, examplesJson: e.target.value })}
            fullWidth
            multiline
            minRows={10}
            maxRows={20}
            placeholder={SAMPLE_JSON}
            error={!!jsonError}
            helperText={jsonError || 'Field names must match the signature that will use this dataset.'}
            sx={{ '& textarea': { fontFamily: 'monospace', fontSize: 13 } }}
          />
        </Stack>
      </DialogContent>
      <DialogActions sx={{ px: 3, pb: 2.5 }}>
        <Button onClick={onClose} disabled={saving}>
          Cancel
        </Button>
        <Button variant="contained" onClick={save} disabled={saving}>
          {editing ? 'Save Changes' : 'Create Dataset'}
        </Button>
      </DialogActions>
    </Dialog>
  );
}

const EMPTY: DspyDataset = {
  datasetId: '',
  name: '',
  description: '',
  kind: 'train',
  examples: [],
  exampleCount: 0,
  createdAt: '',
  updatedAt: '',
};

export default function DspyDatasets({ dspy }: { dspy: UseDspyResult }) {
  const { enqueueSnackbar } = useSnackbar();
  const { datasets, createDataset, updateDataset, deleteDataset } = dspy;

  const [dialogOpen, setDialogOpen] = React.useState(false);
  const [editingDataset, setEditingDataset] = React.useState<DspyDataset | null>(null);
  const [deleting, setDeleting] = React.useState<DspyDataset | null>(null);

  const openCreate = () => {
    setEditingDataset(null);
    setDialogOpen(true);
  };

  const handleSave = async (data: DspyDatasetPayload) => {
    if (editingDataset) {
      await updateDataset(editingDataset.datasetId, data);
      enqueueSnackbar('Dataset updated', { variant: 'success' });
    } else {
      await createDataset(data);
      enqueueSnackbar('Dataset created', { variant: 'success' });
    }
  };

  const handleDelete = async () => {
    if (!deleting) return;
    await deleteDataset(deleting.datasetId);
    enqueueSnackbar('Dataset deleted', { variant: 'success' });
    setDeleting(null);
  };

  return (
    <Stack spacing={2.5}>
      <Stack direction="row" justifyContent="space-between" alignItems="center">
        <Typography variant="body2" color="text.secondary">
          {datasets.length} dataset{datasets.length === 1 ? '' : 's'} — used by Evaluation and Optimization
        </Typography>
        <Button variant="contained" startIcon={<AddIcon />} onClick={openCreate}>
          New Dataset
        </Button>
      </Stack>

      {datasets.length === 0 ? (
        <EmptyState icon={DatasetIcon} title="No datasets yet" description="Create a labelled dataset to evaluate and optimize your programs against real examples." action={{ label: 'New Dataset', onClick: openCreate }} />
      ) : (
        <Grid container spacing={2}>
          {datasets.map((dataset, i) => (
            <Grid key={dataset.datasetId} size={{ xs: 12, sm: 6, lg: 4 }} component={motion.div} initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.28, delay: i * 0.03 }}>
              <Card variant="outlined" sx={{ height: '100%' }}>
                <CardContent sx={{ display: 'flex', flexDirection: 'column', gap: 1, height: '100%' }}>
                  <Stack direction="row" justifyContent="space-between" alignItems="flex-start">
                    <Typography variant="subtitle1" sx={{ fontWeight: 700 }} noWrap title={dataset.name}>
                      {dataset.name}
                    </Typography>
                    <Chip size="small" color={KIND_COLOR[dataset.kind]} label={dataset.kind} />
                  </Stack>
                  <Typography variant="body2" color="text.secondary" sx={{ minHeight: 40 }}>
                    {dataset.description || 'No description'}
                  </Typography>
                  <Typography variant="caption" color="text.secondary">
                    {dataset.exampleCount} example{dataset.exampleCount === 1 ? '' : 's'}
                  </Typography>
                  <Stack direction="row" justifyContent="flex-end" spacing={0.5} sx={{ mt: 'auto' }}>
                    <Tooltip title="Edit">
                      <IconButton
                        size="small"
                        onClick={() => {
                          setEditingDataset(dataset);
                          setDialogOpen(true);
                        }}
                      >
                        <EditIcon fontSize="small" />
                      </IconButton>
                    </Tooltip>
                    <Tooltip title="Delete">
                      <IconButton size="small" onClick={() => setDeleting(dataset)}>
                        <DeleteIcon fontSize="small" />
                      </IconButton>
                    </Tooltip>
                  </Stack>
                </CardContent>
              </Card>
            </Grid>
          ))}
        </Grid>
      )}

      <DatasetDialog open={dialogOpen} editing={!!editingDataset} initial={toForm(editingDataset ?? EMPTY)} onClose={() => setDialogOpen(false)} onSave={handleSave} />

      <ConfirmDialog open={!!deleting} title="Delete dataset?" message={`This permanently deletes "${deleting?.name}" and its ${deleting?.exampleCount ?? 0} example(s).`} confirmLabel="Delete" destructive onCancel={() => setDeleting(null)} onConfirm={handleDelete} />
    </Stack>
  );
}
