'use client';

import * as React from 'react';
import AutorenewIcon from '@mui/icons-material/Autorenew';
import CheckCircleIcon from '@mui/icons-material/CheckCircle';
import ErrorIcon from '@mui/icons-material/Error';
import HubIcon from '@mui/icons-material/Hub';
import PlayArrowIcon from '@mui/icons-material/PlayArrow';
import PsychologyIcon from '@mui/icons-material/Psychology';
import {
  Box,
  Button,
  Card,
  CardContent,
  Chip,
  Divider,
  Grid,
  LinearProgress,
  Paper,
  Stack,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableRow,
  Typography,
} from '@mui/material';

import { EmptyState } from '@/components/common/StateViews';
import type { VectorizationJob } from '@/types/dataops';

interface VectorizationCenterProps {
  jobs: VectorizationJob[];
  onRun(jobId: string): Promise<void>;
}

function statusColor(status: VectorizationJob['status']): 'default' | 'success' | 'warning' | 'error' {
  switch (status) {
    case 'Completed':
      return 'success';
    case 'Running':
      return 'warning';
    case 'Failed':
      return 'error';
    default:
      return 'default';
  }
}

function statusIcon(status: VectorizationJob['status']) {
  switch (status) {
    case 'Completed':
      return <CheckCircleIcon fontSize="small" />;
    case 'Running':
      return <AutorenewIcon fontSize="small" />;
    case 'Failed':
      return <ErrorIcon fontSize="small" />;
    default:
      return <PlayArrowIcon fontSize="small" />;
  }
}

export default function VectorizationCenter({ jobs, onRun }: VectorizationCenterProps) {
  const [runningId, setRunningId] = React.useState<string | null>(null);

  const completed = jobs.filter((job) => job.status === 'Completed').length;
  const running = jobs.filter((job) => job.status === 'Running').length;
  const failed = jobs.filter((job) => job.status === 'Failed').length;
  const totalEmbeddings = jobs.reduce((sum, job) => sum + job.embeddingCount, 0);
  const totalChunks = jobs.reduce((sum, job) => sum + job.chunkCount, 0);

  async function run(jobId: string) {
    setRunningId(jobId);
    try {
      await onRun(jobId);
    } finally {
      setRunningId(null);
    }
  }

  return (
    <Stack spacing={3}>
      <Box display="flex" justifyContent="space-between" alignItems="center">
        <Typography variant="h6">Vectorization Center</Typography>
        <Chip icon={<PsychologyIcon />} label="Embeddings &amp; Vector Indexes" color="primary" />
      </Box>

      <Grid container spacing={2}>
        <Grid size={{ xs: 6, md: 2.4 }}>
          <Paper sx={{ p: 3 }}>
            <Typography variant="h4">{jobs.length}</Typography>
            <Typography>Jobs</Typography>
          </Paper>
        </Grid>
        <Grid size={{ xs: 6, md: 2.4 }}>
          <Paper sx={{ p: 3 }}>
            <Typography variant="h4">{completed}</Typography>
            <Typography>Completed</Typography>
          </Paper>
        </Grid>
        <Grid size={{ xs: 6, md: 2.4 }}>
          <Paper sx={{ p: 3 }}>
            <Typography variant="h4">{running}</Typography>
            <Typography>Running</Typography>
          </Paper>
        </Grid>
        <Grid size={{ xs: 6, md: 2.4 }}>
          <Paper sx={{ p: 3 }}>
            <Typography variant="h4">{totalChunks.toLocaleString()}</Typography>
            <Typography>Chunks</Typography>
          </Paper>
        </Grid>
        <Grid size={{ xs: 12, md: 2.4 }}>
          <Paper sx={{ p: 3 }}>
            <Typography variant="h4">{totalEmbeddings.toLocaleString()}</Typography>
            <Typography>Embeddings</Typography>
          </Paper>
        </Grid>
      </Grid>

      <Card>
        <CardContent>
          <Typography variant="h6">Vectorization Jobs</Typography>
          <Divider sx={{ my: 2 }} />
          {jobs.length === 0 ? (
            <EmptyState
              title="No vectorization jobs yet"
              description="Upload documents into a Knowledge Studio base — every document already in the platform becomes a live embedding job here."
              dense
            />
          ) : (
            <Table>
              <TableHead>
                <TableRow>
                  <TableCell>Asset</TableCell>
                  <TableCell>Embedding Model</TableCell>
                  <TableCell>Vector Store</TableCell>
                  <TableCell>Chunks</TableCell>
                  <TableCell>Embeddings</TableCell>
                  <TableCell>Status</TableCell>
                  <TableCell width={180}>Progress</TableCell>
                  <TableCell align="right">Action</TableCell>
                </TableRow>
              </TableHead>
              <TableBody>
                {jobs.map((job) => {
                  const progress =
                    job.status === 'Completed' ? 100 : job.status === 'Running' ? 60 : job.status === 'Pending' ? 5 : 0;
                  const isRunning = runningId === job.jobId;
                  return (
                    <TableRow key={job.jobId} hover>
                      <TableCell>
                        <Typography fontWeight={700}>{job.assetId}</Typography>
                      </TableCell>
                      <TableCell>{job.embeddingModel}</TableCell>
                      <TableCell>{job.vectorStore}</TableCell>
                      <TableCell>{job.chunkCount.toLocaleString()}</TableCell>
                      <TableCell>{job.embeddingCount.toLocaleString()}</TableCell>
                      <TableCell>
                        <Chip size="small" icon={statusIcon(job.status)} color={statusColor(job.status)} label={job.status} />
                      </TableCell>
                      <TableCell>
                        <LinearProgress variant="determinate" value={progress} color={job.status === 'Failed' ? 'error' : 'primary'} />
                      </TableCell>
                      <TableCell align="right">
                        <Button
                          size="small"
                          variant="outlined"
                          disabled={isRunning}
                          startIcon={isRunning ? <AutorenewIcon fontSize="small" /> : <PlayArrowIcon fontSize="small" />}
                          onClick={() => void run(job.jobId)}
                        >
                          {isRunning ? 'Running…' : 'Run'}
                        </Button>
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
          <HubIcon color="primary" />
          <Box>
            <Typography fontWeight={700}>Vectorization Guidance</Typography>
            <Typography color="text.secondary">
              Regularly synchronize enterprise datasets with vector indexes, choose embedding models that match your
              retrieval workload, and monitor chunk quality to improve RAG relevance and search performance.
            </Typography>
          </Box>
        </Stack>
      </Paper>

      {jobs.length > 0 && (
        <Paper sx={{ p: 3 }}>
          <Stack direction="row" spacing={2} flexWrap="wrap" useFlexGap>
            <Chip color="success" label={`${completed} Completed`} />
            <Chip color="warning" label={`${running} Running`} />
            <Chip color="error" label={`${failed} Failed`} />
          </Stack>
        </Paper>
      )}
    </Stack>
  );
}
