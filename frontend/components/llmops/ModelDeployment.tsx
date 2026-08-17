'use client';

import * as React from 'react';
import { Add, Delete, Memory, Pause, PlayArrow, RestartAlt, RocketLaunch } from '@mui/icons-material';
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
import type { AIModel, DeploymentTarget, GPUResource, ModelDeployment as ModelDeploymentType } from '@/types/llmops';

interface ModelDeploymentProps {
  models: AIModel[];
  deployments: ModelDeploymentType[];
  gpuResources: GPUResource[];
  onDeploy: (deployment: Partial<ModelDeploymentType>) => Promise<void>;
  onRestart: (deploymentId: string) => Promise<void>;
  onStop: (deploymentId: string) => Promise<void>;
  onDelete: (deploymentId: string) => Promise<void>;
}

const TARGETS: DeploymentTarget[] = [
  'Kubernetes',
  'vLLM',
  'Ollama',
  'Triton',
  'NIM',
  'TGI',
  'SageMaker',
  'VertexAI',
  'AzureAI',
  'Edge',
];

const EMPTY_DEPLOYMENT: Partial<ModelDeploymentType> = {
  modelId: '',
  target: 'Kubernetes',
  replicas: 1,
};

function deploymentColor(status: ModelDeploymentType['status']) {
  switch (status) {
    case 'Running':
      return 'success' as const;
    case 'Deploying':
      return 'warning' as const;
    case 'Updating':
      return 'info' as const;
    case 'Stopped':
      return 'default' as const;
    case 'Failed':
      return 'error' as const;
    default:
      return 'default' as const;
  }
}

export default function ModelDeployment({
  models,
  deployments,
  gpuResources,
  onDeploy,
  onRestart,
  onStop,
  onDelete,
}: ModelDeploymentProps) {
  const [dialogOpen, setDialogOpen] = React.useState(false);
  const [deployment, setDeployment] = React.useState<Partial<ModelDeploymentType>>(EMPTY_DEPLOYMENT);
  const [formError, setFormError] = React.useState<string | null>(null);
  const [busy, setBusy] = React.useState(false);

  async function save() {
    setBusy(true);
    setFormError(null);
    try {
      await onDeploy(deployment);
      setDialogOpen(false);
      setDeployment(EMPTY_DEPLOYMENT);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Deployment failed.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <Card>
      <CardContent>
        <Stack spacing={3}>
          <Box display="flex" justifyContent="space-between" alignItems="center">
            <Typography variant="h6">Model Deployment</Typography>
            <Button
              variant="contained"
              startIcon={<Add />}
              disabled={models.length === 0}
              onClick={() => {
                setFormError(null);
                setDeployment({ ...EMPTY_DEPLOYMENT, modelId: models[0]?.modelId ?? '' });
                setDialogOpen(true);
              }}
            >
              Deploy Model
            </Button>
          </Box>

          <Divider />

          <Grid container spacing={2}>
            <Grid size={{ xs: 12, md: 3 }}>
              <Chip
                icon={<RocketLaunch />}
                color="primary"
                sx={{ width: '100%' }}
                label={`Deployments: ${deployments.length}`}
              />
            </Grid>
            <Grid size={{ xs: 12, md: 3 }}>
              <Chip
                color="success"
                sx={{ width: '100%' }}
                label={`Running: ${deployments.filter((d) => d.status === 'Running').length}`}
              />
            </Grid>
            <Grid size={{ xs: 12, md: 3 }}>
              <Chip
                color="warning"
                sx={{ width: '100%' }}
                label={`Deploying: ${deployments.filter((d) => d.status === 'Deploying').length}`}
              />
            </Grid>
            <Grid size={{ xs: 12, md: 3 }}>
              <Chip
                color="error"
                sx={{ width: '100%' }}
                label={`Failed: ${deployments.filter((d) => d.status === 'Failed').length}`}
              />
            </Grid>
          </Grid>

          {deployments.length === 0 ? (
            <EmptyState
              title="No deployments yet"
              description="Deploy a registered model to Kubernetes, vLLM, Ollama or another serving target."
            />
          ) : (
            <Table>
              <TableHead>
                <TableRow>
                  <TableCell>Model</TableCell>
                  <TableCell>Target</TableCell>
                  <TableCell>Status</TableCell>
                  <TableCell>Replicas</TableCell>
                  <TableCell>GPU</TableCell>
                  <TableCell>Endpoint</TableCell>
                  <TableCell align="right">Actions</TableCell>
                </TableRow>
              </TableHead>
              <TableBody>
                {deployments.map((item) => (
                  <TableRow hover key={item.deploymentId}>
                    <TableCell>
                      <Typography fontWeight={600}>{item.modelName || item.modelId}</Typography>
                      {item.lastError && (
                        <Typography variant="caption" color="error.main">
                          {item.lastError}
                        </Typography>
                      )}
                    </TableCell>
                    <TableCell>
                      <Chip size="small" label={item.target} />
                    </TableCell>
                    <TableCell>
                      <Chip size="small" color={deploymentColor(item.status)} label={item.status} />
                    </TableCell>
                    <TableCell>{item.replicas}</TableCell>
                    <TableCell>{item.gpuType ?? '-'}</TableCell>
                    <TableCell>
                      <Typography variant="caption" sx={{ fontFamily: 'monospace' }}>
                        {item.endpoint}
                      </Typography>
                    </TableCell>
                    <TableCell align="right">
                      <Stack direction="row" justifyContent="flex-end">
                        <Button
                          size="small"
                          startIcon={<RestartAlt />}
                          onClick={() => void onRestart(item.deploymentId)}
                        >
                          Restart
                        </Button>
                        <Button
                          size="small"
                          startIcon={<Pause />}
                          disabled={item.status === 'Stopped'}
                          onClick={() => void onStop(item.deploymentId)}
                        >
                          Stop
                        </Button>
                        <Button
                          size="small"
                          color="error"
                          startIcon={<Delete />}
                          onClick={() => void onDelete(item.deploymentId)}
                        >
                          Delete
                        </Button>
                      </Stack>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}

          <Divider />
          <Typography variant="h6">GPU Resources</Typography>
          <Grid container spacing={2}>
            {gpuResources.map((gpu) => (
              <Grid key={gpu.gpuId} size={{ xs: 12, md: 4 }}>
                <Card variant="outlined">
                  <CardContent>
                    <Stack spacing={1.5}>
                      <Stack direction="row" justifyContent="space-between" alignItems="center">
                        <Typography fontWeight={700}>{gpu.name}</Typography>
                        <Chip icon={<Memory />} size="small" label={`${gpu.memoryGB} GB`} />
                      </Stack>
                      <Typography variant="caption" color="text.secondary">
                        Utilization
                      </Typography>
                      <LinearProgress variant="determinate" value={gpu.utilizationPercent} />
                      <Stack direction="row" justifyContent="space-between">
                        <Typography variant="caption">{gpu.utilizationPercent}%</Typography>
                        <Typography variant="caption">{gpu.temperatureCelsius}°C</Typography>
                      </Stack>
                    </Stack>
                  </CardContent>
                </Card>
              </Grid>
            ))}
          </Grid>
        </Stack>
      </CardContent>

      <Dialog open={dialogOpen} onClose={() => setDialogOpen(false)} maxWidth="sm" fullWidth>
        <DialogTitle>Deploy Model</DialogTitle>
        <DialogContent>
          <Stack spacing={2} mt={2}>
            {formError && <Alert severity="error">{formError}</Alert>}
            <FormControl fullWidth>
              <InputLabel>Model</InputLabel>
              <Select
                value={deployment.modelId ?? ''}
                label="Model"
                onChange={(e) => setDeployment({ ...deployment, modelId: e.target.value })}
              >
                {models.map((model) => (
                  <MenuItem key={model.modelId} value={model.modelId}>
                    {model.name}
                  </MenuItem>
                ))}
              </Select>
            </FormControl>
            <FormControl fullWidth>
              <InputLabel>Target</InputLabel>
              <Select
                value={deployment.target ?? 'Kubernetes'}
                label="Target"
                onChange={(e) => setDeployment({ ...deployment, target: e.target.value as DeploymentTarget })}
              >
                {TARGETS.map((target) => (
                  <MenuItem key={target} value={target}>
                    {target}
                  </MenuItem>
                ))}
              </Select>
            </FormControl>
            <TextField
              label="Replicas"
              type="number"
              fullWidth
              value={deployment.replicas ?? 1}
              onChange={(e) => setDeployment({ ...deployment, replicas: Number(e.target.value) })}
            />
          </Stack>
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setDialogOpen(false)}>Cancel</Button>
          <Button variant="contained" startIcon={<PlayArrow />} disabled={busy} onClick={() => void save()}>
            Deploy
          </Button>
        </DialogActions>
      </Dialog>
    </Card>
  );
}
