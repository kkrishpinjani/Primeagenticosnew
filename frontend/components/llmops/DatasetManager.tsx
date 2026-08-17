'use client';

import * as React from 'react';
import { Add, Delete, Edit, RemoveCircleOutline, Storage, UploadFile } from '@mui/icons-material';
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
  FormControl,
  Grid,
  IconButton,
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
import type { Dataset, DatasetRecord, DatasetType } from '@/types/llmops';

interface DatasetManagerProps {
  datasets: Dataset[];
  onUpload: (dataset: Partial<Dataset>) => Promise<void>;
  onUpdate: (datasetId: string, dataset: Partial<Dataset>) => Promise<void>;
  onDelete: (datasetId: string) => Promise<void>;
}

const TYPES: DatasetType[] = ['Training', 'Validation', 'Testing', 'Evaluation', 'Synthetic'];

const EMPTY_DATASET: Partial<Dataset> = {
  name: '',
  type: 'Training',
  version: '1.0.0',
  recordCount: 0,
  sizeMB: 0,
  owner: '',
  records: [],
};

export default function DatasetManager({ datasets, onUpload, onUpdate, onDelete }: DatasetManagerProps) {
  const [dialogOpen, setDialogOpen] = React.useState(false);
  const [editing, setEditing] = React.useState<Partial<Dataset>>(EMPTY_DATASET);
  const [busy, setBusy] = React.useState(false);

  const records = editing.records ?? [];

  function updateRecord(index: number, field: keyof DatasetRecord, value: string) {
    const next = records.map((r, i) => (i === index ? { ...r, [field]: value } : r));
    setEditing({ ...editing, records: next });
  }

  function addRecord() {
    setEditing({ ...editing, records: [...records, { prompt: '', expectedAnswer: '' }] });
  }

  function removeRecord(index: number) {
    setEditing({ ...editing, records: records.filter((_, i) => i !== index) });
  }

  async function save() {
    setBusy(true);
    try {
      if (editing.datasetId) {
        await onUpdate(editing.datasetId, editing);
      } else {
        await onUpload(editing);
      }
      setEditing(EMPTY_DATASET);
      setDialogOpen(false);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Card>
      <CardContent>
        <Stack spacing={3}>
          <Box display="flex" justifyContent="space-between" alignItems="center">
            <Typography variant="h6">Dataset Manager</Typography>
            <Button
              variant="contained"
              startIcon={<UploadFile />}
              onClick={() => {
                setEditing(EMPTY_DATASET);
                setDialogOpen(true);
              }}
            >
              Upload Dataset
            </Button>
          </Box>

          <Divider />

          <Grid container spacing={2}>
            <Grid size={{ xs: 12, md: 3 }}>
              <Chip icon={<Storage />} color="primary" sx={{ width: '100%' }} label={`Datasets: ${datasets.length}`} />
            </Grid>
            <Grid size={{ xs: 12, md: 3 }}>
              <Chip color="success" sx={{ width: '100%' }} label={`Training: ${datasets.filter((d) => d.type === 'Training').length}`} />
            </Grid>
            <Grid size={{ xs: 12, md: 3 }}>
              <Chip color="info" sx={{ width: '100%' }} label={`Evaluation: ${datasets.filter((d) => d.type === 'Evaluation').length}`} />
            </Grid>
            <Grid size={{ xs: 12, md: 3 }}>
              <Chip color="secondary" sx={{ width: '100%' }} label={`Synthetic: ${datasets.filter((d) => d.type === 'Synthetic').length}`} />
            </Grid>
          </Grid>

          {datasets.length === 0 ? (
            <EmptyState title="No datasets uploaded" description="Upload a training, validation, testing, evaluation or synthetic dataset." />
          ) : (
            <Table>
              <TableHead>
                <TableRow>
                  <TableCell>Name</TableCell>
                  <TableCell>Type</TableCell>
                  <TableCell>Version</TableCell>
                  <TableCell>Records</TableCell>
                  <TableCell>Size (MB)</TableCell>
                  <TableCell>Owner</TableCell>
                  <TableCell align="right">Actions</TableCell>
                </TableRow>
              </TableHead>
              <TableBody>
                {datasets.map((dataset) => (
                  <TableRow hover key={dataset.datasetId}>
                    <TableCell>
                      <Typography fontWeight={700}>{dataset.name}</Typography>
                    </TableCell>
                    <TableCell>
                      <Chip size="small" label={dataset.type} />
                    </TableCell>
                    <TableCell>{dataset.version}</TableCell>
                    <TableCell>{dataset.recordCount.toLocaleString()}</TableCell>
                    <TableCell>{dataset.sizeMB.toLocaleString()}</TableCell>
                    <TableCell>{dataset.owner}</TableCell>
                    <TableCell align="right">
                      <Stack direction="row" justifyContent="flex-end">
                        <Button
                          size="small"
                          startIcon={<Edit />}
                          onClick={() => {
                            setEditing(dataset);
                            setDialogOpen(true);
                          }}
                        >
                          Edit
                        </Button>
                        <Button size="small" color="error" startIcon={<Delete />} onClick={() => void onDelete(dataset.datasetId)}>
                          Delete
                        </Button>
                      </Stack>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </Stack>
      </CardContent>

      <Dialog open={dialogOpen} onClose={() => setDialogOpen(false)} maxWidth="sm" fullWidth>
        <DialogTitle>{editing.datasetId ? 'Edit Dataset' : 'Upload Dataset'}</DialogTitle>
        <DialogContent>
          <Stack spacing={2} mt={2}>
            <TextField
              label="Dataset Name"
              fullWidth
              value={editing.name ?? ''}
              onChange={(e) => setEditing({ ...editing, name: e.target.value })}
            />
            <FormControl fullWidth>
              <InputLabel>Dataset Type</InputLabel>
              <Select
                value={editing.type ?? 'Training'}
                label="Dataset Type"
                onChange={(e) => setEditing({ ...editing, type: e.target.value as DatasetType })}
              >
                {TYPES.map((type) => (
                  <MenuItem key={type} value={type}>
                    {type}
                  </MenuItem>
                ))}
              </Select>
            </FormControl>
            <TextField
              label="Version"
              fullWidth
              value={editing.version ?? ''}
              onChange={(e) => setEditing({ ...editing, version: e.target.value })}
            />
            {records.length === 0 && (
              <TextField
                label="Record Count"
                type="number"
                fullWidth
                helperText="Only used when no prompt/answer records are added below."
                value={editing.recordCount ?? 0}
                onChange={(e) => setEditing({ ...editing, recordCount: Number(e.target.value) })}
              />
            )}
            <TextField
              label="Size (MB)"
              type="number"
              fullWidth
              value={editing.sizeMB ?? 0}
              onChange={(e) => setEditing({ ...editing, sizeMB: Number(e.target.value) })}
            />
            <TextField
              label="Owner"
              fullWidth
              value={editing.owner ?? ''}
              onChange={(e) => setEditing({ ...editing, owner: e.target.value })}
            />

            <Divider />
            <Stack direction="row" justifyContent="space-between" alignItems="center">
              <Typography variant="subtitle2">
                Real content — prompt / expected-answer pairs ({records.length})
              </Typography>
              <Button size="small" startIcon={<Add />} onClick={addRecord}>
                Add Record
              </Button>
            </Stack>
            <Typography variant="caption" color="text.secondary">
              These are the actual records an evaluation run sends to a model and grades the
              response against. Leave "Expected Answer" blank to just check the model produced a
              non-empty response.
            </Typography>

            {records.map((record, index) => (
              <Stack key={index} direction="row" spacing={1} alignItems="flex-start">
                <TextField
                  label={`Prompt ${index + 1}`}
                  fullWidth
                  multiline
                  minRows={1}
                  value={record.prompt}
                  onChange={(e) => updateRecord(index, 'prompt', e.target.value)}
                />
                <TextField
                  label="Expected Answer"
                  fullWidth
                  multiline
                  minRows={1}
                  value={record.expectedAnswer}
                  onChange={(e) => updateRecord(index, 'expectedAnswer', e.target.value)}
                />
                <IconButton size="small" color="error" onClick={() => removeRecord(index)} sx={{ mt: 1 }}>
                  <RemoveCircleOutline fontSize="small" />
                </IconButton>
              </Stack>
            ))}
          </Stack>
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setDialogOpen(false)}>Cancel</Button>
          <Button variant="contained" disabled={busy} onClick={() => void save()}>
            Save
          </Button>
        </DialogActions>
      </Dialog>
    </Card>
  );
}
