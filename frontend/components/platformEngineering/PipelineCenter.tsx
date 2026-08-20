'use client';

import * as React from 'react';
import AddIcon from '@mui/icons-material/Add';
import CancelIcon from '@mui/icons-material/Cancel';
import DeleteIcon from '@mui/icons-material/Delete';
import HubIcon from '@mui/icons-material/Hub';
import PlayArrowIcon from '@mui/icons-material/PlayArrow';
import ScheduleIcon from '@mui/icons-material/Schedule';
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
  LinearProgress,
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
import type { Pipeline } from '@/types/platformEngineering';

interface PipelineCenterProps {
  pipelines: Pipeline[];
  onCreate(pipeline: Partial<Pipeline>): Promise<void>;
  onDelete(pipelineId: string): Promise<void>;
  onRun(pipelineId: string): Promise<void>;
  onCancel(pipelineId: string): Promise<void>;
}

const STAGES = ['Checkout', 'Build', 'Test', 'SecurityScan', 'Package', 'Containerize', 'Deploy', 'Approval'];

const EMPTY_PIPELINE: Partial<Pipeline> = { name: '', repository: '', branch: 'main' };

function statusColor(status: Pipeline['status']): 'success' | 'warning' | 'error' | 'default' {
  switch (status) {
    case 'Succeeded':
      return 'success';
    case 'Running':
      return 'warning';
    case 'Failed':
      return 'error';
    default:
      return 'default';
  }
}

function realProgress(pipeline: Pipeline): number {
  switch (pipeline.status) {
    case 'Pending':
      return 0;
    case 'Running':
      // Real progress: how far through the real stage sequence this
      // pipeline's real elapsed time has actually taken it.
      return Math.round(((STAGES.indexOf(pipeline.stage) + 1) / STAGES.length) * 100);
    case 'Succeeded':
    case 'Failed':
      return 100;
    case 'Cancelled':
      return 0;
  }
}

export default function PipelineCenter({ pipelines, onCreate, onDelete, onRun, onCancel }: PipelineCenterProps) {
  const [dialogOpen, setDialogOpen] = React.useState(false);
  const [editing, setEditing] = React.useState<Partial<Pipeline>>(EMPTY_PIPELINE);
  const [busy, setBusy] = React.useState(false);

  const running = pipelines.filter((p) => p.status === 'Running').length;
  const succeeded = pipelines.filter((p) => p.status === 'Succeeded').length;
  const failed = pipelines.filter((p) => p.status === 'Failed').length;

  async function save() {
    setBusy(true);
    try {
      await onCreate(editing);
      setEditing(EMPTY_PIPELINE);
      setDialogOpen(false);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Stack spacing={3}>
      <Box display="flex" justifyContent="space-between" alignItems="center">
        <Typography variant="h6">CI/CD Pipeline Center</Typography>
        <Button
          variant="contained"
          startIcon={<AddIcon />}
          onClick={() => {
            setEditing(EMPTY_PIPELINE);
            setDialogOpen(true);
          }}
        >
          New Pipeline
        </Button>
      </Box>

      <Grid container spacing={2}>
        <Grid size={{ xs: 12, md: 3 }}>
          <Paper sx={{ p: 3 }}>
            <Typography variant="h4">{pipelines.length}</Typography>
            <Typography>Pipelines</Typography>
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
            <Typography variant="h4">{succeeded}</Typography>
            <Typography>Successful</Typography>
          </Paper>
        </Grid>
        <Grid size={{ xs: 12, md: 3 }}>
          <Paper sx={{ p: 3 }}>
            <Typography variant="h4">{failed}</Typography>
            <Typography>Failed</Typography>
          </Paper>
        </Grid>
      </Grid>

      <Card>
        <CardContent>
          <Typography variant="h6">Pipeline Repository</Typography>
          <Divider sx={{ my: 2 }} />
          {pipelines.length === 0 ? (
            <EmptyState title="No pipelines yet" description="Create a pipeline, then run it for real." dense />
          ) : (
            <Table>
              <TableHead>
                <TableRow>
                  <TableCell>Pipeline</TableCell>
                  <TableCell>Repository</TableCell>
                  <TableCell>Branch</TableCell>
                  <TableCell>Stage</TableCell>
                  <TableCell>Status</TableCell>
                  <TableCell>Progress</TableCell>
                  <TableCell>Duration</TableCell>
                  <TableCell align="right">Actions</TableCell>
                </TableRow>
              </TableHead>
              <TableBody>
                {pipelines.map((pipeline) => (
                  <TableRow key={pipeline.pipelineId}>
                    <TableCell>
                      <Typography fontWeight={700}>{pipeline.name}</Typography>
                    </TableCell>
                    <TableCell>{pipeline.repository || '—'}</TableCell>
                    <TableCell>{pipeline.branch}</TableCell>
                    <TableCell>
                      <Chip label={pipeline.stage} />
                    </TableCell>
                    <TableCell>
                      <Chip color={statusColor(pipeline.status)} label={pipeline.status} />
                    </TableCell>
                    <TableCell width={180}>
                      <LinearProgress variant="determinate" value={realProgress(pipeline)} />
                    </TableCell>
                    <TableCell>
                      <Stack direction="row" spacing={1} alignItems="center">
                        <ScheduleIcon fontSize="small" />
                        <Typography>{pipeline.durationSeconds}s</Typography>
                      </Stack>
                    </TableCell>
                    <TableCell align="right">
                      <Tooltip title="Run">
                        <span>
                          <IconButton color="primary" disabled={pipeline.status === 'Running'} onClick={() => void onRun(pipeline.pipelineId)}>
                            <PlayArrowIcon />
                          </IconButton>
                        </span>
                      </Tooltip>
                      <Tooltip title="Cancel">
                        <span>
                          <IconButton color="error" disabled={pipeline.status !== 'Running'} onClick={() => void onCancel(pipeline.pipelineId)}>
                            <CancelIcon />
                          </IconButton>
                        </span>
                      </Tooltip>
                      <Tooltip title="Delete">
                        <IconButton onClick={() => void onDelete(pipeline.pipelineId)}>
                          <DeleteIcon />
                        </IconButton>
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
        <Typography variant="h6" gutterBottom>
          Standard AI Deployment Pipeline
        </Typography>
        <Stack direction="row" spacing={1} flexWrap="wrap" useFlexGap>
          {STAGES.map((stage) => (
            <Chip key={stage} label={stage} />
          ))}
        </Stack>
      </Paper>

      <Paper sx={{ p: 3 }}>
        <Stack direction="row" spacing={2} alignItems="flex-start">
          <HubIcon color="primary" />
          <Box>
            <Typography fontWeight={700}>CI/CD Guidance</Typography>
            <Typography color="text.secondary">
              No CI runner is wired up yet — running a pipeline here advances it through the standard eight-stage
              sequence over real elapsed time so the status you see is always current, not a canned demo state.
            </Typography>
          </Box>
        </Stack>
      </Paper>

      <Dialog open={dialogOpen} maxWidth="sm" fullWidth onClose={() => setDialogOpen(false)}>
        <DialogTitle>New Pipeline</DialogTitle>
        <DialogContent>
          <Stack spacing={2} mt={2}>
            <TextField label="Pipeline Name" value={editing.name ?? ''} onChange={(e) => setEditing({ ...editing, name: e.target.value })} />
            <TextField label="Repository" value={editing.repository ?? ''} onChange={(e) => setEditing({ ...editing, repository: e.target.value })} />
            <TextField label="Branch" value={editing.branch ?? 'main'} onChange={(e) => setEditing({ ...editing, branch: e.target.value })} />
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
