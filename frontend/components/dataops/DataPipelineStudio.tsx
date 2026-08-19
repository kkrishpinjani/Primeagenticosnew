'use client';

import * as React from 'react';
import AccountTreeIcon from '@mui/icons-material/AccountTree';
import AddIcon from '@mui/icons-material/Add';
import CheckCircleIcon from '@mui/icons-material/CheckCircle';
import DeleteIcon from '@mui/icons-material/Delete';
import EditIcon from '@mui/icons-material/Edit';
import ErrorIcon from '@mui/icons-material/Error';
import PauseIcon from '@mui/icons-material/Pause';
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
import type { DataPipeline, PipelineStatus, PipelineType } from '@/types/dataops';

interface DataPipelineStudioProps {
  pipelines: DataPipeline[];
  onCreate(pipeline: Partial<DataPipeline>): Promise<void>;
  onUpdate(pipelineId: string, pipeline: Partial<DataPipeline>): Promise<void>;
  onDelete(pipelineId: string): Promise<void>;
  onRun(pipelineId: string): Promise<void>;
}

const TYPES: PipelineType[] = ['ETL', 'ELT', 'Streaming', 'Batch', 'Vectorization'];
const STATUSES: PipelineStatus[] = ['Draft', 'Running', 'Succeeded', 'Failed', 'Paused'];

const EMPTY_PIPELINE: Partial<DataPipeline> = {
  name: '',
  owner: '',
  type: 'ETL',
  status: 'Draft',
  schedule: '',
  source: '',
  destination: '',
};

function statusColor(statusValue: PipelineStatus): 'default' | 'success' | 'warning' | 'error' {
  switch (statusValue) {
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

function statusIcon(statusValue: PipelineStatus) {
  switch (statusValue) {
    case 'Succeeded':
      return <CheckCircleIcon fontSize="small" />;
    case 'Running':
      return <PlayArrowIcon fontSize="small" />;
    case 'Failed':
      return <ErrorIcon fontSize="small" />;
    case 'Paused':
      return <PauseIcon fontSize="small" />;
    default:
      return <ScheduleIcon fontSize="small" />;
  }
}

export default function DataPipelineStudio({ pipelines, onCreate, onUpdate, onDelete, onRun }: DataPipelineStudioProps) {
  const [dialogOpen, setDialogOpen] = React.useState(false);
  const [editing, setEditing] = React.useState<Partial<DataPipeline>>(EMPTY_PIPELINE);
  const [busy, setBusy] = React.useState(false);
  const [runningId, setRunningId] = React.useState<string | null>(null);

  const running = pipelines.filter((p) => p.status === 'Running').length;
  const successful = pipelines.filter((p) => p.status === 'Succeeded').length;
  const failed = pipelines.filter((p) => p.status === 'Failed').length;

  function openCreate() {
    setEditing(EMPTY_PIPELINE);
    setDialogOpen(true);
  }

  async function save() {
    setBusy(true);
    try {
      if (editing.pipelineId) {
        await onUpdate(editing.pipelineId, editing);
      } else {
        await onCreate(editing);
      }
      setDialogOpen(false);
      setEditing(EMPTY_PIPELINE);
    } finally {
      setBusy(false);
    }
  }

  async function run(pipelineId: string) {
    setRunningId(pipelineId);
    try {
      await onRun(pipelineId);
    } finally {
      setRunningId(null);
    }
  }

  return (
    <Stack spacing={3}>
      <Box display="flex" justifyContent="space-between" alignItems="center" flexWrap="wrap" gap={1.5}>
        <Typography variant="h6">Data Pipeline Studio</Typography>
        <Button variant="contained" startIcon={<AddIcon />} onClick={openCreate}>
          New Pipeline
        </Button>
      </Box>

      <Grid container spacing={2}>
        <Grid size={{ xs: 6, md: 3 }}>
          <Paper sx={{ p: 3 }}>
            <Typography variant="h4">{pipelines.length}</Typography>
            <Typography>Pipelines</Typography>
          </Paper>
        </Grid>
        <Grid size={{ xs: 6, md: 3 }}>
          <Paper sx={{ p: 3 }}>
            <Typography variant="h4">{running}</Typography>
            <Typography>Running</Typography>
          </Paper>
        </Grid>
        <Grid size={{ xs: 6, md: 3 }}>
          <Paper sx={{ p: 3 }}>
            <Typography variant="h4">{successful}</Typography>
            <Typography>Successful</Typography>
          </Paper>
        </Grid>
        <Grid size={{ xs: 6, md: 3 }}>
          <Paper sx={{ p: 3 }}>
            <Typography variant="h4">{failed}</Typography>
            <Typography>Failed</Typography>
          </Paper>
        </Grid>
      </Grid>

      <Card>
        <CardContent>
          <Typography variant="h6">Pipeline Register</Typography>
          <Divider sx={{ my: 2 }} />
          {pipelines.length === 0 ? (
            <EmptyState
              title="No pipelines yet"
              description="Register an ETL, ELT, streaming, batch, or vectorization pipeline to orchestrate real data movement."
              dense
              action={{ label: 'New Pipeline', onClick: openCreate }}
            />
          ) : (
            <Table>
              <TableHead>
                <TableRow>
                  <TableCell>Name</TableCell>
                  <TableCell>Type</TableCell>
                  <TableCell>Status</TableCell>
                  <TableCell>Owner</TableCell>
                  <TableCell>Source</TableCell>
                  <TableCell>Destination</TableCell>
                  <TableCell>Schedule</TableCell>
                  <TableCell>Last Run</TableCell>
                  <TableCell align="right">Actions</TableCell>
                </TableRow>
              </TableHead>
              <TableBody>
                {pipelines.map((pipeline) => (
                  <TableRow key={pipeline.pipelineId} hover>
                    <TableCell>
                      <Stack direction="row" spacing={1} alignItems="center">
                        <AccountTreeIcon fontSize="small" color="action" />
                        <Typography fontWeight={700}>{pipeline.name}</Typography>
                      </Stack>
                    </TableCell>
                    <TableCell>
                      <Chip size="small" label={pipeline.type} />
                    </TableCell>
                    <TableCell>
                      <Chip
                        size="small"
                        icon={statusIcon(pipeline.status)}
                        color={statusColor(pipeline.status)}
                        label={runningId === pipeline.pipelineId ? 'Running…' : pipeline.status}
                      />
                    </TableCell>
                    <TableCell>{pipeline.owner || '—'}</TableCell>
                    <TableCell>{pipeline.source || '—'}</TableCell>
                    <TableCell>{pipeline.destination || '—'}</TableCell>
                    <TableCell>{pipeline.schedule || '—'}</TableCell>
                    <TableCell>{pipeline.lastRun ? new Date(pipeline.lastRun).toLocaleString() : '—'}</TableCell>
                    <TableCell align="right">
                      <IconButton
                        size="small"
                        color="success"
                        disabled={runningId === pipeline.pipelineId}
                        onClick={() => void run(pipeline.pipelineId)}
                      >
                        <PlayArrowIcon fontSize="small" />
                      </IconButton>
                      <IconButton
                        size="small"
                        onClick={() => {
                          setEditing(pipeline);
                          setDialogOpen(true);
                        }}
                      >
                        <EditIcon fontSize="small" />
                      </IconButton>
                      <IconButton size="small" color="error" onClick={() => void onDelete(pipeline.pipelineId)}>
                        <DeleteIcon fontSize="small" />
                      </IconButton>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>

      {pipelines.length > 0 && (
        <Paper sx={{ p: 3 }}>
          <Typography gutterBottom>Overall Pipeline Success Rate</Typography>
          <LinearProgress variant="determinate" value={pipelines.length === 0 ? 0 : (successful / pipelines.length) * 100} />
          <Typography mt={1} variant="caption" color="text.secondary">
            {pipelines.length === 0 ? 0 : Math.round((successful / pipelines.length) * 100)}% successful
          </Typography>
        </Paper>
      )}

      <Dialog open={dialogOpen} maxWidth="sm" fullWidth onClose={() => setDialogOpen(false)}>
        <DialogTitle>{editing.pipelineId ? 'Edit Pipeline' : 'New Pipeline'}</DialogTitle>
        <DialogContent>
          <Stack spacing={2} mt={2}>
            <TextField
              label="Pipeline Name"
              value={editing.name ?? ''}
              onChange={(e) => setEditing({ ...editing, name: e.target.value })}
            />
            <TextField
              label="Owner"
              value={editing.owner ?? ''}
              onChange={(e) => setEditing({ ...editing, owner: e.target.value })}
            />
            <TextField
              label="Source"
              value={editing.source ?? ''}
              onChange={(e) => setEditing({ ...editing, source: e.target.value })}
            />
            <TextField
              label="Destination"
              value={editing.destination ?? ''}
              onChange={(e) => setEditing({ ...editing, destination: e.target.value })}
            />
            <TextField
              label="Schedule"
              placeholder="e.g. 0 * * * * or Hourly"
              value={editing.schedule ?? ''}
              onChange={(e) => setEditing({ ...editing, schedule: e.target.value })}
            />
            <TextField
              select
              label="Pipeline Type"
              value={editing.type ?? 'ETL'}
              onChange={(e) => setEditing({ ...editing, type: e.target.value as PipelineType })}
            >
              {TYPES.map((type) => (
                <MenuItem key={type} value={type}>
                  {type}
                </MenuItem>
              ))}
            </TextField>
            <TextField
              select
              label="Status"
              value={editing.status ?? 'Draft'}
              onChange={(e) => setEditing({ ...editing, status: e.target.value as PipelineStatus })}
            >
              {STATUSES.map((statusValue) => (
                <MenuItem key={statusValue} value={statusValue}>
                  {statusValue}
                </MenuItem>
              ))}
            </TextField>
          </Stack>
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setDialogOpen(false)}>Cancel</Button>
          <Button variant="contained" disabled={busy || !(editing.name ?? '').trim()} onClick={() => void save()}>
            Save
          </Button>
        </DialogActions>
      </Dialog>
    </Stack>
  );
}
