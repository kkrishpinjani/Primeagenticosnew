'use client';

import * as React from 'react';
import ArchiveIcon from '@mui/icons-material/Archive';
import AddIcon from '@mui/icons-material/Add';
import PlayArrowIcon from '@mui/icons-material/PlayArrow';
import ScienceIcon from '@mui/icons-material/Science';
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
  Grid,
  IconButton,
  MenuItem,
  Paper,
  Stack,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableRow,
  TextField,
  Tooltip,
  Typography,
} from '@mui/material';

import { EmptyState } from '@/components/common/StateViews';
import type { Experiment, ExperimentRun, ExperimentType } from '@/types/research';

interface ExperimentCenterProps {
  experiments: Experiment[];
  runs: ExperimentRun[];
  onCreate(experiment: Partial<Experiment>): Promise<void>;
  onRun(experimentId: string): Promise<void>;
  onArchive(experimentId: string): Promise<void>;
}

const TYPES: ExperimentType[] = ['Prompt', 'Model', 'Hyperparameter', 'Benchmark', 'ABTest'];

const EMPTY_EXPERIMENT: Partial<Experiment> = { name: '', description: '', type: 'Model', modelName: '' };

function statusColor(status: Experiment['status']): 'success' | 'warning' | 'error' | 'default' | 'info' {
  switch (status) {
    case 'Completed':
      return 'success';
    case 'Running':
    case 'Queued':
      return 'warning';
    case 'Failed':
      return 'error';
    case 'Archived':
      return 'default';
    default:
      return 'info';
  }
}

export default function ExperimentCenter({ experiments, runs, onCreate, onRun, onArchive }: ExperimentCenterProps) {
  const [dialogOpen, setDialogOpen] = React.useState(false);
  const [editing, setEditing] = React.useState<Partial<Experiment>>(EMPTY_EXPERIMENT);
  const [busy, setBusy] = React.useState(false);

  const running = experiments.filter((e) => e.status === 'Running').length;
  const completed = experiments.filter((e) => e.status === 'Completed').length;
  const archived = experiments.filter((e) => e.status === 'Archived').length;

  const runsByExperiment = React.useMemo(() => {
    const counts = new Map<string, number>();
    runs.forEach((r) => counts.set(r.experimentId, (counts.get(r.experimentId) ?? 0) + 1));
    return counts;
  }, [runs]);

  async function save() {
    setBusy(true);
    try {
      await onCreate(editing);
      setEditing(EMPTY_EXPERIMENT);
      setDialogOpen(false);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Stack spacing={3}>
      <Box display="flex" justifyContent="space-between" alignItems="center">
        <Typography variant="h6">Experiment Center</Typography>
        <Button
          variant="contained"
          startIcon={<AddIcon />}
          onClick={() => {
            setEditing(EMPTY_EXPERIMENT);
            setDialogOpen(true);
          }}
        >
          New Experiment
        </Button>
      </Box>

      <Grid container spacing={2}>
        <Grid size={{ xs: 12, md: 3 }}>
          <Paper sx={{ p: 3 }}>
            <Typography variant="h4">{experiments.length}</Typography>
            <Typography>Experiments</Typography>
          </Paper>
        </Grid>
        <Grid size={{ xs: 12, md: 3 }}>
          <Paper sx={{ p: 3 }}>
            <Typography variant="h4">{running}</Typography>
            <Typography>Running</Typography>
          </Paper>
        </Grid>
        <Grid size={{ xs: 12, md: 3 }}>
          <Paper sx={{ p: 3 }}>
            <Typography variant="h4">{completed}</Typography>
            <Typography>Completed</Typography>
          </Paper>
        </Grid>
        <Grid size={{ xs: 12, md: 3 }}>
          <Paper sx={{ p: 3 }}>
            <Typography variant="h4">{archived}</Typography>
            <Typography>Archived</Typography>
          </Paper>
        </Grid>
      </Grid>

      <Card>
        <CardContent>
          <Typography variant="h6">Experiment Registry</Typography>
          <Divider sx={{ my: 2 }} />
          {experiments.length === 0 ? (
            <EmptyState title="No experiments yet" description="Create an experiment, then run it for real." dense />
          ) : (
            <Table>
              <TableHead>
                <TableRow>
                  <TableCell>Experiment</TableCell>
                  <TableCell>Type</TableCell>
                  <TableCell>Model</TableCell>
                  <TableCell>Owner</TableCell>
                  <TableCell>Status</TableCell>
                  <TableCell>Runs</TableCell>
                  <TableCell align="right">Actions</TableCell>
                </TableRow>
              </TableHead>
              <TableBody>
                {experiments.map((experiment) => (
                  <TableRow key={experiment.experimentId}>
                    <TableCell>
                      <Typography fontWeight={700}>{experiment.name}</Typography>
                      {experiment.description && (
                        <Typography variant="body2" color="text.secondary" noWrap sx={{ maxWidth: 260 }}>
                          {experiment.description}
                        </Typography>
                      )}
                    </TableCell>
                    <TableCell>
                      <Chip label={experiment.type} />
                    </TableCell>
                    <TableCell>{experiment.modelName || '—'}</TableCell>
                    <TableCell>{experiment.owner || '—'}</TableCell>
                    <TableCell>
                      <Chip color={statusColor(experiment.status)} label={experiment.status} />
                    </TableCell>
                    <TableCell>{runsByExperiment.get(experiment.experimentId) ?? 0}</TableCell>
                    <TableCell align="right">
                      <Tooltip title="Run (uses the model's most recent real LLMOps evaluation)">
                        <span>
                          <IconButton
                            color="primary"
                            disabled={experiment.status === 'Archived'}
                            onClick={() => void onRun(experiment.experimentId)}
                          >
                            <PlayArrowIcon />
                          </IconButton>
                        </span>
                      </Tooltip>
                      <Tooltip title="Archive">
                        <span>
                          <IconButton
                            disabled={experiment.status === 'Archived'}
                            onClick={() => void onArchive(experiment.experimentId)}
                          >
                            <ArchiveIcon />
                          </IconButton>
                        </span>
                      </Tooltip>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>

      <Paper sx={{ p: 3 }}>
        <Stack direction="row" spacing={2} alignItems="flex-start">
          <ScienceIcon color="primary" />
          <Box>
            <Typography fontWeight={700}>How &quot;Run&quot; Works</Typography>
            <Typography color="text.secondary">
              There is no training engine wired up here. Running an experiment looks up its model&apos;s most
              recent real evaluation in LLMOps and copies that real accuracy/latency into a new run — the same
              number the LLMOps Evaluation tab shows. If the model has never been evaluated, the run honestly
              records zeros.
            </Typography>
          </Box>
        </Stack>
      </Paper>

      <Dialog open={dialogOpen} maxWidth="sm" fullWidth onClose={() => setDialogOpen(false)}>
        <DialogTitle>New Experiment</DialogTitle>
        <DialogContent>
          <Stack spacing={2} mt={2}>
            <TextField label="Name" value={editing.name ?? ''} onChange={(e) => setEditing({ ...editing, name: e.target.value })} />
            <TextField
              label="Description"
              multiline
              minRows={2}
              value={editing.description ?? ''}
              onChange={(e) => setEditing({ ...editing, description: e.target.value })}
            />
            <TextField
              select
              label="Type"
              value={editing.type ?? 'Model'}
              onChange={(e) => setEditing({ ...editing, type: e.target.value as ExperimentType })}
            >
              {TYPES.map((type) => (
                <MenuItem key={type} value={type}>
                  {type}
                </MenuItem>
              ))}
            </TextField>
            <TextField
              label="Model Name"
              helperText="Match an existing LLMOps model name to get a real evaluation-derived run."
              value={editing.modelName ?? ''}
              onChange={(e) => setEditing({ ...editing, modelName: e.target.value })}
            />
          </Stack>
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setDialogOpen(false)}>Cancel</Button>
          <Button variant="contained" disabled={busy} onClick={() => void save()}>
            Save
          </Button>
        </DialogActions>
      </Dialog>
    </Stack>
  );
}
