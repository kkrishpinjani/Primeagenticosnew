'use client';

import * as React from 'react';
import CheckCircleIcon from '@mui/icons-material/CheckCircle';
import RocketLaunchIcon from '@mui/icons-material/RocketLaunch';
import SettingsBackupRestoreIcon from '@mui/icons-material/SettingsBackupRestore';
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
  Tooltip,
  Typography,
} from '@mui/material';

import { EmptyState } from '@/components/common/StateViews';
import type { Deployment } from '@/types/platformEngineering';

interface DeploymentCenterProps {
  deployments: Deployment[];
  onDeploy(deploymentId: string): Promise<void>;
  onRollback(deploymentId: string): Promise<void>;
}

function statusColor(status: Deployment['status']): 'success' | 'warning' | 'error' | 'default' {
  switch (status) {
    case 'Running':
      return 'success';
    case 'Deploying':
      return 'warning';
    case 'Failed':
      return 'error';
    default:
      return 'default';
  }
}

export default function DeploymentCenter({ deployments, onDeploy, onRollback }: DeploymentCenterProps) {
  const deploying = deployments.filter((d) => d.status === 'Deploying').length;
  const running = deployments.filter((d) => d.status === 'Running').length;
  const failed = deployments.filter((d) => d.status === 'Failed').length;

  return (
    <Stack spacing={3}>
      <Box display="flex" justifyContent="space-between" alignItems="center">
        <Typography variant="h6">Deployment Center</Typography>
        <Chip icon={<RocketLaunchIcon />} color="primary" label="Release Management" />
      </Box>

      <Grid container spacing={2}>
        <Grid size={{ xs: 12, md: 3 }}>
          <Paper sx={{ p: 3 }}>
            <Typography variant="h4">{deployments.length}</Typography>
            <Typography>Deployments</Typography>
          </Paper>
        </Grid>
        <Grid size={{ xs: 12, md: 3 }}>
          <Paper sx={{ p: 3 }}>
            <Typography variant="h4">{deploying}</Typography>
            <Typography>Deploying</Typography>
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
            <Typography variant="h4">{failed}</Typography>
            <Typography>Failed</Typography>
          </Paper>
        </Grid>
      </Grid>

      <Card>
        <CardContent>
          <Typography variant="h6">Deployment Repository</Typography>
          <Divider sx={{ my: 2 }} />
          {deployments.length === 0 ? (
            <EmptyState
              title="No deployments yet"
              description="Deployments are a live view over LLMOps's real model deployments — register and deploy a model in the LLMOps Center to see it here."
              dense
            />
          ) : (
            <Table>
              <TableHead>
                <TableRow>
                  <TableCell>Application</TableCell>
                  <TableCell>Environment</TableCell>
                  <TableCell>Version</TableCell>
                  <TableCell>Strategy</TableCell>
                  <TableCell>Status</TableCell>
                  <TableCell>Deployed By</TableCell>
                  <TableCell align="right">Actions</TableCell>
                </TableRow>
              </TableHead>
              <TableBody>
                {deployments.map((deployment) => (
                  <TableRow key={deployment.deploymentId}>
                    <TableCell>
                      <Typography fontWeight={700}>{deployment.application}</Typography>
                    </TableCell>
                    <TableCell>{deployment.environment}</TableCell>
                    <TableCell>{deployment.version}</TableCell>
                    <TableCell>
                      <Chip color="success" label={deployment.strategy} />
                    </TableCell>
                    <TableCell>
                      <Stack spacing={0.5} sx={{ minWidth: 120 }}>
                        <Chip color={statusColor(deployment.status)} label={deployment.status} />
                        {deployment.status === 'Deploying' && <LinearProgress />}
                      </Stack>
                    </TableCell>
                    <TableCell>{deployment.deployedBy}</TableCell>
                    <TableCell align="right">
                      <Tooltip title="Deploy (restarts the real underlying model deployment)">
                        <Button size="small" startIcon={<RocketLaunchIcon />} onClick={() => void onDeploy(deployment.deploymentId)}>
                          Deploy
                        </Button>
                      </Tooltip>
                      <Tooltip title="Rollback (stops the real underlying model deployment)">
                        <Button size="small" color="warning" startIcon={<SettingsBackupRestoreIcon />} onClick={() => void onRollback(deployment.deploymentId)}>
                          Rollback
                        </Button>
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
          Deployment Strategy
        </Typography>
        <Stack direction="row" spacing={1} flexWrap="wrap" useFlexGap>
          <Chip color="success" label="Rolling (the only strategy this platform actually implements)" />
        </Stack>
      </Paper>

      <Paper sx={{ p: 3 }}>
        <Stack direction="row" spacing={2} alignItems="flex-start">
          <CheckCircleIcon color="primary" />
          <Box>
            <Typography fontWeight={700}>Deployment Best Practices</Typography>
            <Typography color="text.secondary">
              This view controls the same real model deployments LLMOps manages — Deploy performs a real restart,
              Rollback performs a real stop. Blue/Green, Canary, and multi-region promotion aren't implemented, so
              they aren't offered as options here.
            </Typography>
          </Box>
        </Stack>
      </Paper>
    </Stack>
  );
}
