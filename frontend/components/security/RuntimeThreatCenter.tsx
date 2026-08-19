'use client';

import * as React from 'react';
import CheckCircleIcon from '@mui/icons-material/CheckCircle';
import CloudSyncIcon from '@mui/icons-material/CloudSync';
import HubIcon from '@mui/icons-material/Hub';
import NotificationsActiveIcon from '@mui/icons-material/NotificationsActive';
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
import type { ConnectorSecurity, McpSecurity, RuntimeThreatAlert, TrustLevel } from '@/types/security';

interface RuntimeThreatCenterProps {
  alerts: RuntimeThreatAlert[];
  mcpServers: McpSecurity[];
  connectors: ConnectorSecurity[];
  onAcknowledge(alertId: string): Promise<void>;
}

function severityColor(severity: string): 'default' | 'info' | 'warning' | 'error' {
  switch (severity) {
    case 'Critical':
      return 'error';
    case 'Error':
    case 'High':
      return 'error';
    case 'Warning':
    case 'Medium':
      return 'warning';
    default:
      return 'info';
  }
}

function trustColor(level: TrustLevel): 'success' | 'warning' | 'error' {
  if (level === 'High') return 'success';
  if (level === 'Medium') return 'warning';
  return 'error';
}

export default function RuntimeThreatCenter({ alerts, mcpServers, connectors, onAcknowledge }: RuntimeThreatCenterProps) {
  const [acking, setAcking] = React.useState<string | null>(null);
  const active = alerts.filter((a) => !a.acknowledged);

  async function acknowledge(alertId: string) {
    setAcking(alertId);
    try {
      await onAcknowledge(alertId);
    } finally {
      setAcking(null);
    }
  }

  return (
    <Stack spacing={3}>
      <Box display="flex" justifyContent="space-between" alignItems="center">
        <Typography variant="h6">Runtime Threat Detection</Typography>
        <Chip icon={<NotificationsActiveIcon />} label={`${active.length} active`} color={active.length > 0 ? 'warning' : 'success'} />
      </Box>

      <Card>
        <CardContent>
          <Typography variant="h6">Live Threat Monitoring</Typography>
          <Typography variant="body2" color="text.secondary" gutterBottom>
            Real agent/workflow anomalies, stuck executions, SLA breaches, and escalated guardrail violations.
          </Typography>
          <Divider sx={{ my: 2 }} />
          {alerts.length === 0 ? (
            <EmptyState title="No runtime threats detected" description="Agent behavior, tool usage, and MCP activity look normal." dense />
          ) : (
            <Table size="small">
              <TableHead>
                <TableRow>
                  <TableCell>Severity</TableCell>
                  <TableCell>Title</TableCell>
                  <TableCell>Source</TableCell>
                  <TableCell>Execution</TableCell>
                  <TableCell>Raised</TableCell>
                  <TableCell align="right">Action</TableCell>
                </TableRow>
              </TableHead>
              <TableBody>
                {alerts.map((alert) => (
                  <TableRow key={alert.alertId} hover>
                    <TableCell>
                      <Chip size="small" color={severityColor(alert.severity)} label={alert.severity} />
                    </TableCell>
                    <TableCell sx={{ maxWidth: 300 }}>
                      <Typography variant="body2" fontWeight={600} noWrap title={alert.title}>
                        {alert.title}
                      </Typography>
                      <Typography variant="caption" color="text.secondary" noWrap title={alert.description}>
                        {alert.description}
                      </Typography>
                    </TableCell>
                    <TableCell>{alert.source}</TableCell>
                    <TableCell>
                      <Typography variant="caption" sx={{ fontFamily: 'monospace' }}>
                        {alert.executionId ?? '—'}
                      </Typography>
                    </TableCell>
                    <TableCell>{new Date(alert.createdAt).toLocaleString()}</TableCell>
                    <TableCell align="right">
                      {alert.acknowledged ? (
                        <Chip size="small" icon={<CheckCircleIcon />} label={alert.acknowledgedBy ?? 'Acknowledged'} />
                      ) : (
                        <Tooltip title="Acknowledge">
                          <span>
                            <IconButton size="small" disabled={acking === alert.alertId} onClick={() => void acknowledge(alert.alertId)}>
                              <CheckCircleIcon fontSize="small" />
                            </IconButton>
                          </span>
                        </Tooltip>
                      )}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardContent>
          <Typography variant="h6">
            <HubIcon fontSize="small" sx={{ verticalAlign: 'middle', mr: 0.5 }} />
            MCP Security Center
          </Typography>
          <Divider sx={{ my: 2 }} />
          {mcpServers.length === 0 ? (
            <EmptyState title="No MCP servers connected" dense />
          ) : (
            <Grid container spacing={2}>
              {mcpServers.map((server) => (
                <Grid key={server.serverId} size={{ xs: 12, md: 6, lg: 4 }}>
                  <Paper sx={{ p: 2.5 }}>
                    <Stack spacing={1}>
                      <Stack direction="row" justifyContent="space-between" alignItems="center">
                        <Typography fontWeight={700} noWrap>
                          {server.name}
                        </Typography>
                        <Chip size="small" color={trustColor(server.trustLevel)} label={`${server.trustLevel} trust`} />
                      </Stack>
                      <Stack direction="row" spacing={1} flexWrap="wrap" useFlexGap>
                        <Chip size="small" variant="outlined" label={server.transport} />
                        <Chip size="small" variant="outlined" label={server.lifecycle} />
                        <Chip
                          size="small"
                          variant="outlined"
                          color={server.authenticated ? 'success' : 'error'}
                          label={server.authenticated ? 'Authenticated' : 'No auth token'}
                        />
                      </Stack>
                      <Typography variant="caption" color="text.secondary">
                        {server.toolCount} tool(s) exposed
                        {server.availabilityPercent != null ? ` · ${server.availabilityPercent.toFixed(1)}% availability` : ''}
                      </Typography>
                      {server.lastError && (
                        <Typography variant="caption" color="error">
                          {server.lastError}
                        </Typography>
                      )}
                    </Stack>
                  </Paper>
                </Grid>
              ))}
            </Grid>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardContent>
          <Typography variant="h6">
            <CloudSyncIcon fontSize="small" sx={{ verticalAlign: 'middle', mr: 0.5 }} />
            Connector Security
          </Typography>
          <Divider sx={{ my: 2 }} />
          {connectors.length === 0 ? (
            <EmptyState title="No connectors installed" dense />
          ) : (
            <Table size="small">
              <TableHead>
                <TableRow>
                  <TableCell>Connector</TableCell>
                  <TableCell>Category</TableCell>
                  <TableCell>Status</TableCell>
                  <TableCell>Trust</TableCell>
                  <TableCell>Last Sync</TableCell>
                </TableRow>
              </TableHead>
              <TableBody>
                {connectors.map((connector) => (
                  <TableRow key={connector.connectorId} hover>
                    <TableCell>{connector.name}</TableCell>
                    <TableCell>
                      <Chip size="small" variant="outlined" label={connector.category} />
                    </TableCell>
                    <TableCell>
                      <Chip size="small" color={connector.status === 'Error' ? 'error' : 'default'} label={connector.status} />
                    </TableCell>
                    <TableCell>
                      <Chip size="small" color={trustColor(connector.trustLevel)} label={connector.trustLevel} />
                    </TableCell>
                    <TableCell>{connector.lastSyncAt ? new Date(connector.lastSyncAt).toLocaleString() : 'Never'}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>
    </Stack>
  );
}
