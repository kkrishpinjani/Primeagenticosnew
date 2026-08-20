'use client';

import * as React from 'react';
import AccountTreeIcon from '@mui/icons-material/AccountTree';
import CheckCircleIcon from '@mui/icons-material/CheckCircle';
import CloudSyncIcon from '@mui/icons-material/CloudSync';
import CommitIcon from '@mui/icons-material/Commit';
import SyncIcon from '@mui/icons-material/Sync';
import WarningAmberIcon from '@mui/icons-material/WarningAmber';
import {
  Box,
  Card,
  CardContent,
  Chip,
  Divider,
  Grid,
  IconButton,
  Paper,
  Stack,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableRow,
  Tooltip,
  Typography,
} from '@mui/material';

import { EmptyState } from '@/components/common/StateViews';
import type { GitRepository } from '@/types/platformEngineering';

interface GitOpsManagerProps {
  repositories: GitRepository[];
  onSync(repositoryId: string): Promise<void>;
}

function syncColor(status: GitRepository['syncStatus']): 'success' | 'warning' | 'default' {
  switch (status) {
    case 'Synced':
      return 'success';
    case 'OutOfSync':
      return 'warning';
    default:
      return 'default';
  }
}

export default function GitOpsManager({ repositories, onSync }: GitOpsManagerProps) {
  const synced = repositories.filter((r) => r.syncStatus === 'Synced').length;
  const outOfSync = repositories.filter((r) => r.syncStatus === 'OutOfSync').length;

  return (
    <Stack spacing={3}>
      <Box display="flex" justifyContent="space-between" alignItems="center">
        <Typography variant="h6">GitOps Manager</Typography>
        <Chip icon={<CloudSyncIcon />} label="GitOps Control Plane" color="primary" />
      </Box>

      <Grid container spacing={2}>
        <Grid size={{ xs: 12, md: 4 }}>
          <Paper sx={{ p: 3 }}>
            <Typography variant="h4">{repositories.length}</Typography>
            <Typography>Repositories</Typography>
          </Paper>
        </Grid>
        <Grid size={{ xs: 12, md: 4 }}>
          <Paper sx={{ p: 3 }}>
            <Typography variant="h4">{synced}</Typography>
            <Typography>Synced</Typography>
          </Paper>
        </Grid>
        <Grid size={{ xs: 12, md: 4 }}>
          <Paper sx={{ p: 3 }}>
            <Typography variant="h4">{outOfSync}</Typography>
            <Typography>Out of Sync</Typography>
          </Paper>
        </Grid>
      </Grid>

      <Card>
        <CardContent>
          <Typography variant="h6">Repository Inventory</Typography>
          <Divider sx={{ my: 2 }} />
          {repositories.length === 0 ? (
            <EmptyState
              title="No repository detected"
              description="`git` isn't reachable on this host, so there's nothing real to report — no repository is shown rather than a fabricated one."
              dense
            />
          ) : (
            <Table>
              <TableHead>
                <TableRow>
                  <TableCell>Repository</TableCell>
                  <TableCell>Provider</TableCell>
                  <TableCell>Default Branch</TableCell>
                  <TableCell>Latest Commit</TableCell>
                  <TableCell>Sync Status</TableCell>
                  <TableCell align="right">Actions</TableCell>
                </TableRow>
              </TableHead>
              <TableBody>
                {repositories.map((repository) => (
                  <TableRow key={repository.repositoryId}>
                    <TableCell>
                      <Typography fontWeight={700}>{repository.name}</Typography>
                    </TableCell>
                    <TableCell>{repository.provider}</TableCell>
                    <TableCell>{repository.defaultBranch}</TableCell>
                    <TableCell>
                      <Stack direction="row" spacing={1} alignItems="center">
                        <CommitIcon fontSize="small" />
                        <Typography variant="body2" sx={{ fontFamily: 'monospace' }}>
                          {repository.latestCommit}
                        </Typography>
                      </Stack>
                    </TableCell>
                    <TableCell>
                      <Chip color={syncColor(repository.syncStatus)} label={repository.syncStatus} />
                    </TableCell>
                    <TableCell align="right">
                      <Tooltip title="Re-read real git state">
                        <IconButton color="primary" onClick={() => void onSync(repository.repositoryId)}>
                          <SyncIcon />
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
          Standard GitOps Workflow
        </Typography>
        <Stack direction="row" spacing={1} flexWrap="wrap" useFlexGap>
          <Chip label="Commit" />
          <Chip label="Pull Request" />
          <Chip label="Merge" />
          <Chip label="Manifest Validation" />
          <Chip label="GitOps Sync" />
          <Chip label="Cluster Apply" />
          <Chip label="Health Check" />
        </Stack>
      </Paper>

      <Paper sx={{ p: 3 }}>
        <Stack direction="row" spacing={2} alignItems="flex-start">
          <AccountTreeIcon color="primary" />
          <Box>
            <Typography fontWeight={700}>GitOps Best Practice</Typography>
            <Typography color="text.secondary">
              The repository above is this platform's own real, live working tree — its branch, commit, and sync
              status are read directly from <code>git</code>, not simulated. "Sync" re-reads that real state; it
              doesn't push or pull, since there's nothing external configured to sync against yet.
            </Typography>
          </Box>
        </Stack>
      </Paper>

      <Paper sx={{ p: 3 }}>
        <Stack direction="row" spacing={2} flexWrap="wrap" useFlexGap>
          <Chip icon={<CheckCircleIcon />} color="success" label={`${synced} Synced`} />
          <Chip icon={<WarningAmberIcon />} color="warning" label={`${outOfSync} Drift Detected`} />
        </Stack>
      </Paper>
    </Stack>
  );
}
