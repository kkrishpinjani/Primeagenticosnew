'use client';

import * as React from 'react';
import { Add, Science, Stop } from '@mui/icons-material';
import {
  Alert,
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
  InputLabel,
  LinearProgress,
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
import type { AIModel, Dataset, Experiment } from '@/types/llmops';

interface ExperimentTrackerProps {
  experiments: Experiment[];
  models: AIModel[];
  datasets: Dataset[];
  onCreate: (experiment: Partial<Experiment>) => Promise<void>;
  onStop: (experimentId: string) => Promise<void>;
}

const EMPTY_EXPERIMENT: Partial<Experiment> = { name: '', modelId: '', datasetId: '' };

function statusColor(status: Experiment['status']) {
  switch (status) {
    case 'Running':
      return 'warning' as const;
    case 'Completed':
      return 'success' as const;
    case 'Failed':
      return 'error' as const;
    default:
      return 'default' as const;
  }
}

export default function ExperimentTracker({
  experiments,
  models,
  datasets,
  onCreate,
  onStop,
}: ExperimentTrackerProps) {
  const [open, setOpen] = React.useState(false);
  const [experiment, setExperiment] = React.useState<Partial<Experiment>>(EMPTY_EXPERIMENT);
  const [formError, setFormError] = React.useState<string | null>(null);
  const [busy, setBusy] = React.useState(false);

  const completed = experiments.filter((e) => e.status === 'Completed').length;
  const progress = experiments.length === 0 ? 0 : (completed / experiments.length) * 100;

  const modelName = React.useCallback(
    (id: string) => models.find((m) => m.modelId === id)?.name ?? id,
    [models],
  );
  const datasetName = React.useCallback(
    (id: string) => datasets.find((d) => d.datasetId === id)?.name ?? id,
    [datasets],
  );

  async function save() {
    setBusy(true);
    setFormError(null);
    try {
      await onCreate(experiment);
      setExperiment(EMPTY_EXPERIMENT);
      setOpen(false);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Could not create the experiment.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <Card>
      <CardContent>
        <Stack spacing={3}>
          <Box display="flex" justifyContent="space-between" alignItems="center">
            <Typography variant="h6">Experiment Tracker</Typography>
            <Button
              variant="contained"
              startIcon={<Add />}
              disabled={models.length === 0 || datasets.length === 0}
              onClick={() => {
                setFormError(null);
                setExperiment({
                  name: '',
                  modelId: models[0]?.modelId ?? '',
                  datasetId: datasets[0]?.datasetId ?? '',
                });
                setOpen(true);
              }}
            >
              New Experiment
            </Button>
          </Box>

          <Divider />

          <Grid container spacing={2}>
            <Grid size={{ xs: 12, md: 3 }}>
              <Chip icon={<Science />} color="primary" sx={{ width: '100%' }} label={`Experiments: ${experiments.length}`} />
            </Grid>
            <Grid size={{ xs: 12, md: 3 }}>
              <Chip color="warning" sx={{ width: '100%' }} label={`Running: ${experiments.filter((e) => e.status === 'Running').length}`} />
            </Grid>
            <Grid size={{ xs: 12, md: 3 }}>
              <Chip color="success" sx={{ width: '100%' }} label={`Completed: ${completed}`} />
            </Grid>
            <Grid size={{ xs: 12, md: 3 }}>
              <Chip color="error" sx={{ width: '100%' }} label={`Failed: ${experiments.filter((e) => e.status === 'Failed').length}`} />
            </Grid>
          </Grid>

          {experiments.length === 0 ? (
            <EmptyState title="No experiments tracked" description="Start an experiment to associate a model with a dataset and monitor its run." />
          ) : (
            <Table>
              <TableHead>
                <TableRow>
                  <TableCell>Name</TableCell>
                  <TableCell>Model</TableCell>
                  <TableCell>Dataset</TableCell>
                  <TableCell>Status</TableCell>
                  <TableCell>Started</TableCell>
                  <TableCell>Completed</TableCell>
                  <TableCell align="right">Actions</TableCell>
                </TableRow>
              </TableHead>
              <TableBody>
                {experiments.map((item) => (
                  <TableRow hover key={item.experimentId}>
                    <TableCell>
                      <Typography fontWeight={700}>{item.name}</Typography>
                    </TableCell>
                    <TableCell>{modelName(item.modelId)}</TableCell>
                    <TableCell>{datasetName(item.datasetId)}</TableCell>
                    <TableCell>
                      <Chip size="small" color={statusColor(item.status)} label={item.status} />
                    </TableCell>
                    <TableCell>{new Date(item.startedAt).toLocaleString()}</TableCell>
                    <TableCell>{item.completedAt ? new Date(item.completedAt).toLocaleString() : '-'}</TableCell>
                    <TableCell align="right">
                      {item.status === 'Running' && (
                        <Button size="small" color="error" startIcon={<Stop />} onClick={() => void onStop(item.experimentId)}>
                          Stop
                        </Button>
                      )}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}

          <Divider />
          <Typography variant="h6">Experiment Activity</Typography>
          <LinearProgress variant="determinate" value={progress} />
        </Stack>
      </CardContent>

      <Dialog open={open} onClose={() => setOpen(false)} maxWidth="sm" fullWidth>
        <DialogTitle>Create Experiment</DialogTitle>
        <DialogContent>
          <Stack spacing={2} mt={2}>
            {formError && <Alert severity="error">{formError}</Alert>}
            <TextField
              label="Experiment Name"
              fullWidth
              value={experiment.name ?? ''}
              onChange={(e) => setExperiment({ ...experiment, name: e.target.value })}
            />
            <FormControl fullWidth>
              <InputLabel>Model</InputLabel>
              <Select
                value={experiment.modelId ?? ''}
                label="Model"
                onChange={(e) => setExperiment({ ...experiment, modelId: e.target.value })}
              >
                {models.map((model) => (
                  <MenuItem key={model.modelId} value={model.modelId}>
                    {model.name}
                  </MenuItem>
                ))}
              </Select>
            </FormControl>
            <FormControl fullWidth>
              <InputLabel>Dataset</InputLabel>
              <Select
                value={experiment.datasetId ?? ''}
                label="Dataset"
                onChange={(e) => setExperiment({ ...experiment, datasetId: e.target.value })}
              >
                {datasets.map((dataset) => (
                  <MenuItem key={dataset.datasetId} value={dataset.datasetId}>
                    {dataset.name}
                  </MenuItem>
                ))}
              </Select>
            </FormControl>
          </Stack>
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setOpen(false)}>Cancel</Button>
          <Button variant="contained" disabled={busy} onClick={() => void save()}>
            Create
          </Button>
        </DialogActions>
      </Dialog>
    </Card>
  );
}
