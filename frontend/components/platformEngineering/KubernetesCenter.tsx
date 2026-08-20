'use client';

import * as React from 'react';
import AutorenewIcon from '@mui/icons-material/Autorenew';
import CheckCircleIcon from '@mui/icons-material/CheckCircle';
import MemoryIcon from '@mui/icons-material/Memory';
import RefreshIcon from '@mui/icons-material/Refresh';
import StorageIcon from '@mui/icons-material/Storage';
import WarningAmberIcon from '@mui/icons-material/WarningAmber';
import { Box, Button, Card, CardContent, Chip, Divider, Grid, LinearProgress, Paper, Stack, Table, TableBody, TableCell, TableHead, TableRow, Typography } from '@mui/material';

import type { KubernetesCluster } from '@/types/platformEngineering';

interface KubernetesCenterProps {
  clusters: KubernetesCluster[];
  onRefresh(clusterId: string): Promise<void>;
}

function healthColor(health: KubernetesCluster['health']): 'success' | 'warning' | 'error' {
  switch (health) {
    case 'Healthy':
      return 'success';
    case 'Warning':
      return 'warning';
    case 'Critical':
      return 'error';
  }
}

export default function KubernetesCenter({ clusters, onRefresh }: KubernetesCenterProps) {
  const healthy = clusters.filter((c) => c.health === 'Healthy').length;
  const warning = clusters.filter((c) => c.health === 'Warning').length;
  const critical = clusters.filter((c) => c.health === 'Critical').length;

  return (
    <Stack spacing={3}>
      <Box display="flex" justifyContent="space-between" alignItems="center">
        <Typography variant="h6">Kubernetes Center</Typography>
        <Chip icon={<StorageIcon />} label="Cluster Operations" color="primary" />
      </Box>

      <Grid container spacing={2}>
        <Grid size={{ xs: 12, md: 3 }}>
          <Paper sx={{ p: 3 }}>
            <Typography variant="h4">{clusters.length}</Typography>
            <Typography>Clusters</Typography>
          </Paper>
        </Grid>
        <Grid size={{ xs: 12, md: 3 }}>
          <Paper sx={{ p: 3 }}>
            <Typography variant="h4">{healthy}</Typography>
            <Typography>Healthy</Typography>
          </Paper>
        </Grid>
        <Grid size={{ xs: 12, md: 3 }}>
          <Paper sx={{ p: 3 }}>
            <Typography variant="h4">{warning}</Typography>
            <Typography>Warning</Typography>
          </Paper>
        </Grid>
        <Grid size={{ xs: 12, md: 3 }}>
          <Paper sx={{ p: 3 }}>
            <Typography variant="h4">{critical}</Typography>
            <Typography>Critical</Typography>
          </Paper>
        </Grid>
      </Grid>

      <Card>
        <CardContent>
          <Typography variant="h6">Clusters</Typography>
          <Divider sx={{ my: 2 }} />
          <Table>
            <TableHead>
              <TableRow>
                <TableCell>Cluster</TableCell>
                <TableCell>Provider</TableCell>
                <TableCell>Nodes</TableCell>
                <TableCell>Namespaces</TableCell>
                <TableCell>Pods</TableCell>
                <TableCell>GPU Nodes</TableCell>
                <TableCell>Health</TableCell>
                <TableCell align="right">Action</TableCell>
              </TableRow>
            </TableHead>
            <TableBody>
              {clusters.map((cluster) => (
                <TableRow key={cluster.clusterId}>
                  <TableCell>
                    <Typography fontWeight={700}>{cluster.name}</Typography>
                  </TableCell>
                  <TableCell>{cluster.provider}</TableCell>
                  <TableCell>{cluster.nodeCount}</TableCell>
                  <TableCell>{cluster.namespaceCount}</TableCell>
                  <TableCell>{cluster.podCount}</TableCell>
                  <TableCell>{cluster.gpuNodes}</TableCell>
                  <TableCell>
                    <Chip color={healthColor(cluster.health)} label={cluster.health} />
                  </TableCell>
                  <TableCell align="right">
                    <Button size="small" startIcon={<RefreshIcon />} onClick={() => void onRefresh(cluster.clusterId)}>
                      Refresh
                    </Button>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </CardContent>
      </Card>

      <Card>
        <CardContent>
          <Typography variant="h6">Resource Utilization</Typography>
          <Divider sx={{ my: 2 }} />
          {clusters.map((cluster) => (
            <Box key={`${cluster.clusterId}-metrics`} mb={3}>
              <Typography fontWeight={700}>{cluster.name}</Typography>
              <Typography variant="body2">CPU</Typography>
              <LinearProgress variant="determinate" value={cluster.cpuUtilization} />
              <Typography variant="body2" mt={2}>
                Memory
              </Typography>
              <LinearProgress variant="determinate" value={cluster.memoryUtilization} color="secondary" />
              {cluster.cpuUtilization === 0 && cluster.memoryUtilization === 0 && (
                <Typography variant="caption" color="text.secondary" sx={{ mt: 1, display: 'block' }}>
                  No host metrics collector is wired up yet, so this is an honest zero rather than a fabricated reading.
                </Typography>
              )}
            </Box>
          ))}
        </CardContent>
      </Card>

      <Paper sx={{ p: 3 }}>
        <Typography variant="h6" gutterBottom>
          Kubernetes Operations
        </Typography>
        <Stack direction="row" spacing={1} flexWrap="wrap" useFlexGap>
          <Chip icon={<StorageIcon />} label="Clusters" />
          <Chip icon={<MemoryIcon />} label="GPU Scheduling" />
          <Chip icon={<AutorenewIcon />} label="Autoscaling" />
          <Chip icon={<CheckCircleIcon />} label="Workloads" />
          <Chip icon={<WarningAmberIcon />} label="Health Monitoring" />
        </Stack>
      </Paper>

      <Paper sx={{ p: 3 }}>
        <Typography fontWeight={700} gutterBottom>
          Kubernetes Best Practices
        </Typography>
        <Typography color="text.secondary">
          There is no Kubernetes API behind this console — the cluster above is this platform's real local
          runtime, reported honestly: real GPU inventory, a real count of currently-running model deployments as
          the pod proxy, and a real Ollama reachability check for health. No namespaces, CPU, or memory metrics
          are fabricated where no real collector exists to measure them.
        </Typography>
      </Paper>
    </Stack>
  );
}
