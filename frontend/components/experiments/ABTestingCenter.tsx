'use client';

import * as React from 'react';
import AddIcon from '@mui/icons-material/Add';
import BiotechIcon from '@mui/icons-material/Biotech';
import EmojiEventsIcon from '@mui/icons-material/EmojiEvents';
import PlayArrowIcon from '@mui/icons-material/PlayArrow';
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
  Paper,
  Slider,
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
import type { ABTest } from '@/types/research';

interface ABTestingCenterProps {
  tests: ABTest[];
  onCreate(test: Partial<ABTest>): Promise<void>;
  onRun(testId: string): Promise<void>;
}

const EMPTY_TEST: Partial<ABTest> = { name: '', modelA: '', modelB: '', trafficAllocationA: 50, trafficAllocationB: 50 };

function statusColor(status: ABTest['status']): 'success' | 'warning' | 'default' {
  switch (status) {
    case 'Completed':
      return 'success';
    case 'Running':
      return 'warning';
    default:
      return 'default';
  }
}

export default function ABTestingCenter({ tests, onCreate, onRun }: ABTestingCenterProps) {
  const [dialogOpen, setDialogOpen] = React.useState(false);
  const [editing, setEditing] = React.useState<Partial<ABTest>>(EMPTY_TEST);
  const [busy, setBusy] = React.useState(false);

  const running = tests.filter((t) => t.status === 'Running').length;
  const completed = tests.filter((t) => t.status === 'Completed').length;

  async function save() {
    setBusy(true);
    try {
      await onCreate(editing);
      setEditing(EMPTY_TEST);
      setDialogOpen(false);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Stack spacing={3}>
      <Box display="flex" justifyContent="space-between" alignItems="center">
        <Typography variant="h6">A/B Testing Center</Typography>
        <Button variant="contained" startIcon={<AddIcon />} onClick={() => setDialogOpen(true)}>
          New A/B Test
        </Button>
      </Box>

      <Grid container spacing={2}>
        <Grid size={{ xs: 12, md: 4 }}>
          <Paper sx={{ p: 3 }}>
            <Typography variant="h4">{tests.length}</Typography>
            <Typography>A/B Tests</Typography>
          </Paper>
        </Grid>
        <Grid size={{ xs: 12, md: 4 }}>
          <Paper sx={{ p: 3 }}>
            <Typography variant="h4">{running}</Typography>
            <Typography>Running</Typography>
          </Paper>
        </Grid>
        <Grid size={{ xs: 12, md: 4 }}>
          <Paper sx={{ p: 3 }}>
            <Typography variant="h4">{completed}</Typography>
            <Typography>Completed</Typography>
          </Paper>
        </Grid>
      </Grid>

      <Card>
        <CardContent>
          <Typography variant="h6">Model Comparisons</Typography>
          <Divider sx={{ my: 2 }} />
          {tests.length === 0 ? (
            <EmptyState title="No A/B tests yet" description="Compare two real LLMOps models by their most recent real evaluation accuracy." dense />
          ) : (
            <Table>
              <TableHead>
                <TableRow>
                  <TableCell>Test</TableCell>
                  <TableCell>Model A</TableCell>
                  <TableCell>Model B</TableCell>
                  <TableCell>Traffic Split</TableCell>
                  <TableCell>Winner</TableCell>
                  <TableCell>Confidence</TableCell>
                  <TableCell>Status</TableCell>
                  <TableCell align="right">Actions</TableCell>
                </TableRow>
              </TableHead>
              <TableBody>
                {tests.map((test) => (
                  <TableRow key={test.testId}>
                    <TableCell>
                      <Typography fontWeight={700}>{test.name}</Typography>
                    </TableCell>
                    <TableCell>{test.modelA || '—'}</TableCell>
                    <TableCell>{test.modelB || '—'}</TableCell>
                    <TableCell>
                      {test.trafficAllocationA}% / {test.trafficAllocationB}%
                    </TableCell>
                    <TableCell>
                      {test.winner ? (
                        <Chip icon={<EmojiEventsIcon />} color="success" label={test.winner} size="small" />
                      ) : (
                        '—'
                      )}
                    </TableCell>
                    <TableCell>{test.statisticalConfidence}%</TableCell>
                    <TableCell>
                      <Chip color={statusColor(test.status)} label={test.status} />
                    </TableCell>
                    <TableCell align="right">
                      <Tooltip title="Run (compares real evaluation accuracy)">
                        <span>
                          <IconButton color="primary" disabled={test.status === 'Completed'} onClick={() => void onRun(test.testId)}>
                            <PlayArrowIcon />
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
          <BiotechIcon color="primary" />
          <Box>
            <Typography fontWeight={700}>No Live Traffic Splitting</Typography>
            <Typography color="text.secondary">
              There is no online traffic-splitting system behind this console. Running a test compares each
              model&apos;s real, most recent LLMOps evaluation accuracy and picks the higher one as the winner.
              Confidence is a transparent heuristic — twice the real accuracy gap, capped at 100 — not a true
              p-value; computing real statistical significance would need raw per-request sample data this
              platform doesn&apos;t collect per variant yet.
            </Typography>
          </Box>
        </Stack>
      </Paper>

      <Dialog open={dialogOpen} maxWidth="sm" fullWidth onClose={() => setDialogOpen(false)}>
        <DialogTitle>New A/B Test</DialogTitle>
        <DialogContent>
          <Stack spacing={2} mt={2}>
            <TextField label="Name" value={editing.name ?? ''} onChange={(e) => setEditing({ ...editing, name: e.target.value })} />
            <TextField label="Model A" value={editing.modelA ?? ''} onChange={(e) => setEditing({ ...editing, modelA: e.target.value })} />
            <TextField label="Model B" value={editing.modelB ?? ''} onChange={(e) => setEditing({ ...editing, modelB: e.target.value })} />
            <Box>
              <Typography variant="body2" gutterBottom>
                Traffic Allocation A: {editing.trafficAllocationA ?? 50}%
              </Typography>
              <Slider
                value={editing.trafficAllocationA ?? 50}
                onChange={(_, value) =>
                  setEditing({
                    ...editing,
                    trafficAllocationA: value as number,
                    trafficAllocationB: 100 - (value as number),
                  })
                }
              />
            </Box>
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
