'use client';

import * as React from 'react';
import AddIcon from '@mui/icons-material/Add';
import StarIcon from '@mui/icons-material/Star';
import TuneIcon from '@mui/icons-material/Tune';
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
  MenuItem,
  Paper,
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
import type { Experiment, HyperparameterTrial, SearchStrategy } from '@/types/research';

interface HyperparameterLabProps {
  trials: HyperparameterTrial[];
  experiments: Experiment[];
  onLog(trial: Partial<HyperparameterTrial>): Promise<void>;
}

const STRATEGIES: SearchStrategy[] = [
  'GridSearch',
  'RandomSearch',
  'BayesianOptimization',
  'Evolutionary',
  'PopulationBasedTraining',
];

const EMPTY_TRIAL = { experimentId: '', strategy: 'GridSearch' as SearchStrategy, parametersText: '{}', objectiveValue: 0 };

export default function HyperparameterLab({ trials, experiments, onLog }: HyperparameterLabProps) {
  const [dialogOpen, setDialogOpen] = React.useState(false);
  const [form, setForm] = React.useState(EMPTY_TRIAL);
  const [parseError, setParseError] = React.useState<string | null>(null);
  const [busy, setBusy] = React.useState(false);

  const bestCount = trials.filter((t) => t.bestTrial).length;
  const strategyCounts = React.useMemo(() => {
    const counts = new Map<string, number>();
    trials.forEach((t) => counts.set(t.strategy, (counts.get(t.strategy) ?? 0) + 1));
    return counts;
  }, [trials]);

  async function save() {
    let parameters: Record<string, number | string>;
    try {
      parameters = JSON.parse(form.parametersText || '{}');
      setParseError(null);
    } catch {
      setParseError('Parameters must be valid JSON, e.g. {"lr": 0.01}');
      return;
    }
    setBusy(true);
    try {
      await onLog({
        experimentId: form.experimentId,
        strategy: form.strategy,
        parameters,
        objectiveValue: form.objectiveValue,
      });
      setForm(EMPTY_TRIAL);
      setDialogOpen(false);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Stack spacing={3}>
      <Box display="flex" justifyContent="space-between" alignItems="center">
        <Typography variant="h6">Hyperparameter Lab</Typography>
        <Button variant="contained" startIcon={<AddIcon />} onClick={() => setDialogOpen(true)}>
          Log Trial
        </Button>
      </Box>

      <Grid container spacing={2}>
        <Grid size={{ xs: 12, md: 4 }}>
          <Paper sx={{ p: 3 }}>
            <Typography variant="h4">{trials.length}</Typography>
            <Typography>Trials Logged</Typography>
          </Paper>
        </Grid>
        <Grid size={{ xs: 12, md: 4 }}>
          <Paper sx={{ p: 3 }}>
            <Typography variant="h4">{bestCount}</Typography>
            <Typography>Best-in-Experiment</Typography>
          </Paper>
        </Grid>
        <Grid size={{ xs: 12, md: 4 }}>
          <Paper sx={{ p: 3 }}>
            <Typography variant="h4">{strategyCounts.size}</Typography>
            <Typography>Strategies Used</Typography>
          </Paper>
        </Grid>
      </Grid>

      <Card>
        <CardContent>
          <Typography variant="h6">Trial Log</Typography>
          <Divider sx={{ my: 2 }} />
          {trials.length === 0 ? (
            <EmptyState title="No trials logged yet" description="Log a real trial result to compare it against others." dense />
          ) : (
            <Table>
              <TableHead>
                <TableRow>
                  <TableCell>Trial</TableCell>
                  <TableCell>Experiment</TableCell>
                  <TableCell>Strategy</TableCell>
                  <TableCell>Parameters</TableCell>
                  <TableCell>Objective</TableCell>
                  <TableCell>Best</TableCell>
                </TableRow>
              </TableHead>
              <TableBody>
                {trials.map((trial) => {
                  const experiment = experiments.find((e) => e.experimentId === trial.experimentId);
                  return (
                    <TableRow key={trial.trialId}>
                      <TableCell>
                        <Typography variant="body2" sx={{ fontFamily: 'monospace' }}>
                          {trial.trialId}
                        </Typography>
                      </TableCell>
                      <TableCell>{experiment?.name ?? trial.experimentId}</TableCell>
                      <TableCell>
                        <Chip label={trial.strategy} />
                      </TableCell>
                      <TableCell>
                        <Typography variant="body2" sx={{ fontFamily: 'monospace' }} noWrap>
                          {JSON.stringify(trial.parameters)}
                        </Typography>
                      </TableCell>
                      <TableCell>{trial.objectiveValue}</TableCell>
                      <TableCell>
                        {trial.bestTrial && <Chip icon={<StarIcon />} color="success" label="Best" size="small" />}
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>

      <Paper sx={{ p: 3 }}>
        <Stack direction="row" spacing={2} alignItems="flex-start">
          <TuneIcon color="primary" />
          <Box>
            <Typography fontWeight={700}>No Automated Optimizer</Typography>
            <Typography color="text.secondary">
              No optimizer (Optuna, Ray Tune, ...) is wired up, so trials aren&apos;t generated automatically — a
              trial is a real result you actually produced elsewhere and are logging here. &quot;Best&quot; is
              computed live as the highest objective value per experiment, never stored redundantly.
            </Typography>
          </Box>
        </Stack>
      </Paper>

      <Dialog open={dialogOpen} maxWidth="sm" fullWidth onClose={() => setDialogOpen(false)}>
        <DialogTitle>Log Hyperparameter Trial</DialogTitle>
        <DialogContent>
          <Stack spacing={2} mt={2}>
            <TextField
              select
              label="Experiment"
              value={form.experimentId}
              onChange={(e) => setForm({ ...form, experimentId: e.target.value })}
            >
              {experiments.map((experiment) => (
                <MenuItem key={experiment.experimentId} value={experiment.experimentId}>
                  {experiment.name}
                </MenuItem>
              ))}
            </TextField>
            <TextField
              select
              label="Strategy"
              value={form.strategy}
              onChange={(e) => setForm({ ...form, strategy: e.target.value as SearchStrategy })}
            >
              {STRATEGIES.map((strategy) => (
                <MenuItem key={strategy} value={strategy}>
                  {strategy}
                </MenuItem>
              ))}
            </TextField>
            <TextField
              label="Parameters (JSON)"
              value={form.parametersText}
              onChange={(e) => setForm({ ...form, parametersText: e.target.value })}
              error={!!parseError}
              helperText={parseError ?? 'e.g. {"lr": 0.01, "batchSize": 32}'}
            />
            <TextField
              label="Objective Value"
              type="number"
              value={form.objectiveValue}
              onChange={(e) => setForm({ ...form, objectiveValue: Number(e.target.value) })}
            />
          </Stack>
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setDialogOpen(false)}>Cancel</Button>
          <Button variant="contained" disabled={busy || !form.experimentId} onClick={() => void save()}>
            Save
          </Button>
        </DialogActions>
      </Dialog>
    </Stack>
  );
}
