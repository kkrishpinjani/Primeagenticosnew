'use client';

import * as React from 'react';
import AnalyticsIcon from '@mui/icons-material/Analytics';
import MemoryIcon from '@mui/icons-material/Memory';
import SmartToyIcon from '@mui/icons-material/SmartToy';
import SpeedIcon from '@mui/icons-material/Speed';
import { Box, Card, CardContent, Chip, Divider, Grid, Paper, Stack, Table, TableBody, TableCell, TableHead, TableRow, Typography } from '@mui/material';

import { EmptyState } from '@/components/common/StateViews';
import type { AgentCost, InfrastructureUsage, ModelCost } from '@/types/finops';

interface ModelCostExplorerProps {
  modelCosts: ModelCost[];
  agentCosts: AgentCost[];
  infrastructure: InfrastructureUsage[];
}

function money(value: number) {
  return `$${value.toFixed(2)}`;
}

export default function ModelCostExplorer({ modelCosts, agentCosts, infrastructure }: ModelCostExplorerProps) {
  const totalModelSpend = modelCosts.reduce((total, model) => total + model.totalCost, 0);
  const totalInfrastructure = infrastructure.reduce((total, resource) => total + resource.cost, 0);
  const averageLatency =
    modelCosts.length === 0 ? 0 : modelCosts.reduce((total, model) => total + model.averageLatencyMs, 0) / modelCosts.length;

  return (
    <Stack spacing={3}>
      <Box display="flex" justifyContent="space-between" alignItems="center">
        <Typography variant="h6">Model Cost Explorer</Typography>
        <Chip icon={<SmartToyIcon />} label="Model Economics" color="primary" />
      </Box>

      <Grid container spacing={2}>
        <Grid size={{ xs: 12, md: 3 }}>
          <Paper sx={{ p: 3 }}>
            <Typography variant="h4">{money(totalModelSpend)}</Typography>
            <Typography>Model Spend</Typography>
          </Paper>
        </Grid>
        <Grid size={{ xs: 12, md: 3 }}>
          <Paper sx={{ p: 3 }}>
            <Typography variant="h4">{money(totalInfrastructure)}</Typography>
            <Typography>Infrastructure</Typography>
          </Paper>
        </Grid>
        <Grid size={{ xs: 12, md: 3 }}>
          <Paper sx={{ p: 3 }}>
            <Typography variant="h4">{averageLatency.toFixed(0)} ms</Typography>
            <Typography>Avg Latency</Typography>
          </Paper>
        </Grid>
        <Grid size={{ xs: 12, md: 3 }}>
          <Paper sx={{ p: 3 }}>
            <Typography variant="h4">{modelCosts.length}</Typography>
            <Typography>Models</Typography>
          </Paper>
        </Grid>
      </Grid>

      <Card>
        <CardContent>
          <Typography variant="h6">Model Comparison</Typography>
          <Divider sx={{ my: 2 }} />
          {modelCosts.length === 0 ? (
            <EmptyState title="No model usage yet" description="Real usage will appear here once models are exercised." dense />
          ) : (
            <Table>
              <TableHead>
                <TableRow>
                  <TableCell>Provider</TableCell>
                  <TableCell>Model</TableCell>
                  <TableCell>Requests</TableCell>
                  <TableCell>Tokens</TableCell>
                  <TableCell>Latency</TableCell>
                  <TableCell>Cost</TableCell>
                  <TableCell>Cost / Request</TableCell>
                  <TableCell>Quality</TableCell>
                </TableRow>
              </TableHead>
              <TableBody>
                {modelCosts.map((model) => (
                  <TableRow key={model.modelId}>
                    <TableCell>{model.provider}</TableCell>
                    <TableCell>
                      <Typography fontWeight={700}>{model.model}</Typography>
                    </TableCell>
                    <TableCell>{model.requests.toLocaleString()}</TableCell>
                    <TableCell>{model.totalTokens.toLocaleString()}</TableCell>
                    <TableCell>
                      <Stack direction="row" spacing={1} alignItems="center">
                        <SpeedIcon fontSize="small" />
                        <Typography>{model.averageLatencyMs} ms</Typography>
                      </Stack>
                    </TableCell>
                    <TableCell>{money(model.totalCost)}</TableCell>
                    <TableCell>{money(model.averageCostPerRequest)}</TableCell>
                    <TableCell>{model.qualityScore?.toFixed(1) ?? '-'}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardContent>
          <Typography variant="h6">Agent Cost Analysis</Typography>
          <Divider sx={{ my: 2 }} />
          {agentCosts.length === 0 ? (
            <EmptyState title="No agent usage yet" description="Real agent run costs will appear here once agents execute." dense />
          ) : (
            <Table>
              <TableHead>
                <TableRow>
                  <TableCell>Agent</TableCell>
                  <TableCell>Requests</TableCell>
                  <TableCell>Avg Tokens</TableCell>
                  <TableCell>Latency</TableCell>
                  <TableCell>Total Cost</TableCell>
                </TableRow>
              </TableHead>
              <TableBody>
                {agentCosts.map((agent) => (
                  <TableRow key={agent.agentId}>
                    <TableCell>
                      <Typography fontWeight={700}>{agent.agentName}</Typography>
                    </TableCell>
                    <TableCell>{agent.requests.toLocaleString()}</TableCell>
                    <TableCell>{agent.averageTokens.toLocaleString()}</TableCell>
                    <TableCell>{agent.averageLatencyMs} ms</TableCell>
                    <TableCell>{money(agent.totalCost)}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardContent>
          <Typography variant="h6">Infrastructure Utilization</Typography>
          <Divider sx={{ my: 2 }} />
          {infrastructure.length === 0 ? (
            <EmptyState title="No GPU inventory registered" description="Register local GPUs from the LLMOps Center to see utilization here." dense />
          ) : (
            <Grid container spacing={2}>
              {infrastructure.map((resource) => (
                <Grid key={resource.infrastructureId} size={{ xs: 12, md: 4 }}>
                  <Paper sx={{ p: 3 }}>
                    <Stack spacing={2}>
                      <MemoryIcon />
                      <Typography fontWeight={700}>{resource.resourceName}</Typography>
                      <Chip label={resource.resourceType} />
                      <Typography>Utilization: {resource.utilizationPercent}%</Typography>
                      <Typography>Cost: {money(resource.cost)}</Typography>
                      <Typography variant="body2" color="text.secondary">
                        {resource.provider}
                      </Typography>
                    </Stack>
                  </Paper>
                </Grid>
              ))}
            </Grid>
          )}
        </CardContent>
      </Card>

      <Paper sx={{ p: 3 }}>
        <Stack direction="row" spacing={2}>
          <AnalyticsIcon color="primary" />
          <Box>
            <Typography fontWeight={700}>FinOps Insight</Typography>
            <Typography color="text.secondary">
              Compare cost, latency, token consumption, and quality together before selecting production models.
              This enables intelligent routing decisions and reduces AI operating costs.
            </Typography>
          </Box>
        </Stack>
      </Paper>
    </Stack>
  );
}
