'use client';

/**
 * Embedded n8n Workflow Automation Studio — governance & control center
 * (Sprint 21).
 *
 * One policy governs the whole connected instance (n8n has one workflow
 * catalogue per instance, not one governance boundary per workflow the way
 * Dify has one per application — see `n8n_governance_service.py`). Every
 * write here appends a real `N8nAuditEvent` — no seeded or sample history.
 */

import * as React from 'react';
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
  FormControlLabel,
  Grid,
  MenuItem,
  Skeleton,
  Slider,
  Stack,
  Switch,
  Tab,
  Tabs,
  TextField,
  Typography,
} from '@mui/material';
import AdminPanelSettingsIcon from '@mui/icons-material/AdminPanelSettings';
import CheckCircleIcon from '@mui/icons-material/CheckCircle';
import CodeIcon from '@mui/icons-material/Code';
import ErrorOutlineIcon from '@mui/icons-material/ErrorOutline';
import ExtensionIcon from '@mui/icons-material/Extension';
import HttpIcon from '@mui/icons-material/Http';
import LockIcon from '@mui/icons-material/Lock';
import PlayArrowIcon from '@mui/icons-material/PlayArrow';
import RefreshIcon from '@mui/icons-material/Refresh';
import SecurityIcon from '@mui/icons-material/Security';
import StorageIcon from '@mui/icons-material/Storage';
import WarningAmberIcon from '@mui/icons-material/WarningAmber';
import WebhookIcon from '@mui/icons-material/Webhook';
import type { SvgIconComponent } from '@mui/icons-material';

import { EmptyState } from '@/components/common/StateViews';
import type {
  N8nAuditEvent,
  N8nConnectionTestResult,
  N8nConnectionUpdatePayload,
  N8nGovernancePolicy,
  N8nInstance,
} from '@/types/n8n';

interface N8nGovernanceProps {
  policy: N8nGovernancePolicy | null;
  loading?: boolean;
  connection: N8nInstance | null;
  auditEvents: N8nAuditEvent[];
  loadingAudit?: boolean;
  onSave: (policy: N8nGovernancePolicy) => Promise<N8nGovernancePolicy>;
  onTestConnection: () => Promise<N8nConnectionTestResult>;
  onUpdateConnection: (payload: N8nConnectionUpdatePayload) => Promise<N8nInstance>;
  onRefreshAudit: () => Promise<void>;
}

function SectionHeader({ icon: Icon, title, description }: { icon: SvgIconComponent; title: string; description: string }) {
  return (
    <Box sx={{ mb: 2 }}>
      <Stack direction="row" spacing={1} alignItems="center">
        <Icon color="primary" fontSize="small" />
        <Typography variant="subtitle1" sx={{ fontWeight: 700 }}>
          {title}
        </Typography>
      </Stack>
      <Typography variant="body2" sx={{ color: 'text.secondary', mt: 0.5 }}>
        {description}
      </Typography>
    </Box>
  );
}

function HealthCard({ title, value, icon: Icon, status, action }: { title: string; value: string; icon: SvgIconComponent; status: 'success' | 'warning' | 'error'; action?: React.ReactNode }) {
  return (
    <Grid size={{ xs: 12, sm: 6, md: 3 }}>
      <Card variant="outlined" sx={{ height: '100%' }}>
        <CardContent>
          <Box
            sx={(t) => ({
              width: 32, height: 32, borderRadius: 1.5, display: 'grid', placeItems: 'center',
              color: t.vars.palette[status].main, bgcolor: `rgba(${t.vars.palette[status].mainChannel} / 0.12)`,
            })}
          >
            <Icon sx={{ fontSize: 18 }} />
          </Box>
          <Typography variant="caption" sx={{ color: 'text.secondary' }}>
            {title}
          </Typography>
          <Typography variant="body1" sx={{ fontWeight: 700 }}>
            {value}
          </Typography>
          {action && <Box sx={{ mt: 1 }}>{action}</Box>}
        </CardContent>
      </Card>
    </Grid>
  );
}

const AUDIT_SEVERITY_COLOR: Record<N8nAuditEvent['severity'], 'default' | 'info' | 'warning' | 'error'> = {
  info: 'info',
  warning: 'warning',
  critical: 'error',
};

export default function N8nGovernance({
  policy, loading = false, connection, auditEvents, loadingAudit = false, onSave, onTestConnection, onUpdateConnection, onRefreshAudit,
}: N8nGovernanceProps) {
  const [draft, setDraft] = React.useState<N8nGovernancePolicy | null>(policy ? { ...policy } : null);
  const [tab, setTab] = React.useState('policies');
  const [saving, setSaving] = React.useState(false);
  const [testing, setTesting] = React.useState(false);
  const [connectionStatus, setConnectionStatus] = React.useState<'unknown' | 'connected' | 'failed'>('unknown');
  const [connectOpen, setConnectOpen] = React.useState(false);
  const [baseUrl, setBaseUrl] = React.useState('');
  const [apiKey, setApiKey] = React.useState('');
  const [connecting, setConnecting] = React.useState(false);
  const [connectError, setConnectError] = React.useState<string | null>(null);

  React.useEffect(() => {
    setDraft(policy ? { ...policy } : null);
  }, [policy]);

  React.useEffect(() => {
    setBaseUrl(connection?.baseUrl ?? '');
  }, [connection?.baseUrl]);

  const update = <K extends keyof N8nGovernancePolicy>(key: K, value: N8nGovernancePolicy[K]) => {
    setDraft((current) => (current ? { ...current, [key]: value } : current));
  };

  const save = async () => {
    if (!draft) return;
    setSaving(true);
    try {
      await onSave(draft);
    } finally {
      setSaving(false);
    }
  };

  const testConnection = async () => {
    setTesting(true);
    try {
      const result = await onTestConnection();
      setConnectionStatus(result.connected ? 'connected' : 'failed');
    } catch {
      setConnectionStatus('failed');
    } finally {
      setTesting(false);
    }
  };

  const connect = async () => {
    if (!baseUrl.trim()) return;
    setConnecting(true);
    setConnectError(null);
    try {
      await onUpdateConnection({ baseUrl: baseUrl.trim(), apiKey: apiKey.trim() || undefined });
      setConnectOpen(false);
      setApiKey('');
      setConnectionStatus('connected');
    } catch (err) {
      setConnectError(err instanceof Error ? err.message : 'Could not connect to that n8n instance.');
    } finally {
      setConnecting(false);
    }
  };

  if (loading || !draft) {
    return <Skeleton variant="rounded" height={360} />;
  }

  return (
    <Stack spacing={3}>
      <Card>
        <CardContent>
          <Stack direction={{ xs: 'column', md: 'row' }} justifyContent="space-between" spacing={2}>
            <Box>
              <Stack direction="row" spacing={1} alignItems="center">
                <AdminPanelSettingsIcon color="primary" />
                <Typography variant="h6" sx={{ fontWeight: 700 }}>
                  n8n Governance
                </Typography>
              </Stack>
              <Typography variant="body2" sx={{ color: 'text.secondary', mt: 0.5 }}>
                Execution policy, workflow limits, security controls and enterprise controls for the connected n8n instance.
              </Typography>
            </Box>
            <Stack direction="row" spacing={1}>
              <Chip icon={<SecurityIcon />} label={draft.enabled ? 'Governed' : 'Disabled'} color={draft.enabled ? 'success' : 'default'} />
              <Button variant="contained" disabled={saving} onClick={() => void save()}>
                {saving ? 'Saving…' : 'Save Changes'}
              </Button>
            </Stack>
          </Stack>
        </CardContent>
      </Card>

      <Grid container spacing={2}>
        <HealthCard
          title="n8n Connection"
          value={connection?.baseUrl ? (connectionStatus === 'failed' ? 'Connection Failed' : connection.status) : 'Not Configured'}
          icon={StorageIcon}
          status={connection?.status === 'connected' && connectionStatus !== 'failed' ? 'success' : connectionStatus === 'failed' ? 'error' : 'warning'}
          action={
            <Button size="small" variant="outlined" startIcon={<RefreshIcon />} disabled={testing} onClick={() => void testConnection()}>
              {testing ? 'Testing…' : 'Test'}
            </Button>
          }
        />
        <HealthCard title="Execution Policy" value={draft.executionPolicy} icon={PlayArrowIcon} status={draft.executionPolicy === 'blocked' ? 'error' : draft.executionPolicy === 'approval' ? 'warning' : 'success'} />
        <HealthCard title="Audit Logging" value={draft.auditLogging ? 'Enabled' : 'Disabled'} icon={SecurityIcon} status={draft.auditLogging ? 'success' : 'warning'} />
        <HealthCard title="PII Protection" value={draft.piiProtection ? 'Enabled' : 'Disabled'} icon={LockIcon} status={draft.piiProtection ? 'success' : 'error'} />
      </Grid>

      <Card>
        <Tabs value={tab} onChange={(_, v) => setTab(v)} variant="scrollable">
          <Tab value="policies" label="Execution" />
          <Tab value="limits" label="Workflow Limits" />
          <Tab value="security" label="Security" />
          <Tab value="enterprise" label="Enterprise Controls" />
          <Tab value="connection" label="Connection" />
          <Tab value="audit" label="Audit Log" />
        </Tabs>
        <Divider />
        <CardContent>
          {tab === 'policies' && (
            <Box>
              <SectionHeader icon={PlayArrowIcon} title="Execution Policy" description="Control whether — and when — n8n workflows are allowed to run." />
              <Stack spacing={2}>
                <FormControlLabel control={<Switch checked={draft.enabled} onChange={(e) => update('enabled', e.target.checked)} />} label="n8n governed and enabled" />
                <TextField select label="Execution Policy" value={draft.executionPolicy} onChange={(e) => update('executionPolicy', e.target.value as N8nGovernancePolicy['executionPolicy'])} sx={{ maxWidth: 320 }}>
                  <MenuItem value="allow">Allow — runs immediately</MenuItem>
                  <MenuItem value="approval">Approval required in production</MenuItem>
                  <MenuItem value="blocked">Blocked — no workflow may run</MenuItem>
                </TextField>
                <FormControlLabel control={<Switch checked={draft.allowProductionExecution} onChange={(e) => update('allowProductionExecution', e.target.checked)} />} label="Allow production execution" />
                <FormControlLabel
                  control={<Switch checked={draft.requireApprovalForProduction} onChange={(e) => update('requireApprovalForProduction', e.target.checked)} />}
                  label="Require approval before running in production"
                />
                <FormControlLabel control={<Switch checked={draft.allowWorkflowActivation} onChange={(e) => update('allowWorkflowActivation', e.target.checked)} />} label="Allow activating workflows" />
              </Stack>
            </Box>
          )}

          {tab === 'limits' && (
            <Box>
              <SectionHeader icon={WarningAmberIcon} title="Workflow Limits" description="Guardrails on concurrency, duration and volume." />
              <Stack spacing={3} sx={{ maxWidth: 480 }}>
                <Box>
                  <Typography variant="caption" sx={{ color: 'text.secondary' }}>
                    Maximum Concurrent Executions: {draft.maxConcurrentExecutions}
                  </Typography>
                  <Slider min={1} max={100} value={draft.maxConcurrentExecutions} onChange={(_, v) => update('maxConcurrentExecutions', v as number)} />
                </Box>
                <Box>
                  <Typography variant="caption" sx={{ color: 'text.secondary' }}>
                    Maximum Execution Duration: {draft.maxExecutionDurationSeconds}s
                  </Typography>
                  <Slider min={30} max={3600} step={30} value={draft.maxExecutionDurationSeconds} onChange={(_, v) => update('maxExecutionDurationSeconds', v as number)} />
                </Box>
                <TextField label="Daily Execution Limit" type="number" value={draft.dailyExecutionLimit} onChange={(e) => update('dailyExecutionLimit', Number(e.target.value))} />
                <TextField label="Monthly Execution Limit" type="number" value={draft.monthlyExecutionLimit} onChange={(e) => update('monthlyExecutionLimit', Number(e.target.value))} />
                <TextField label="Retention (days)" type="number" value={draft.retentionDays} onChange={(e) => update('retentionDays', Number(e.target.value))} />
              </Stack>
            </Box>
          )}

          {tab === 'security' && (
            <Box>
              <SectionHeader icon={SecurityIcon} title="Security Controls" description="What kinds of nodes and outbound calls governed workflows may use." />
              <Stack spacing={1.5}>
                <FormControlLabel control={<Switch checked={draft.allowWebhooks} onChange={(e) => update('allowWebhooks', e.target.checked)} />} label={<Stack direction="row" spacing={1} alignItems="center"><WebhookIcon fontSize="small" /><span>Allow webhook triggers</span></Stack>} />
                <FormControlLabel control={<Switch checked={draft.allowExternalHttp} onChange={(e) => update('allowExternalHttp', e.target.checked)} />} label={<Stack direction="row" spacing={1} alignItems="center"><HttpIcon fontSize="small" /><span>Allow HTTP requests / external APIs</span></Stack>} />
                <FormControlLabel control={<Switch checked={draft.allowCodeNodes} onChange={(e) => update('allowCodeNodes', e.target.checked)} />} label={<Stack direction="row" spacing={1} alignItems="center"><CodeIcon fontSize="small" /><span>Allow Code nodes</span></Stack>} />
                <FormControlLabel control={<Switch checked={draft.allowCommunityNodes} onChange={(e) => update('allowCommunityNodes', e.target.checked)} />} label={<Stack direction="row" spacing={1} alignItems="center"><ExtensionIcon fontSize="small" /><span>Allow community nodes</span></Stack>} />
                <FormControlLabel control={<Switch checked={draft.allowFileOperations} onChange={(e) => update('allowFileOperations', e.target.checked)} />} label="Allow file operations" />
                <FormControlLabel control={<Switch checked={draft.piiProtection} onChange={(e) => update('piiProtection', e.target.checked)} />} label="PII protection" />
              </Stack>
            </Box>
          )}

          {tab === 'enterprise' && (
            <Box>
              <SectionHeader icon={AdminPanelSettingsIcon} title="Enterprise Controls" description="RBAC, credentials, auditing and deployment governance." />
              <Stack spacing={1.5}>
                <FormControlLabel control={<Switch checked={draft.auditLogging} onChange={(e) => update('auditLogging', e.target.checked)} />} label="Audit logging (every governance action, real-time)" />
                <FormControlLabel control={<Switch checked={draft.allowCredentialCreation} onChange={(e) => update('allowCredentialCreation', e.target.checked)} />} label="Allow creating new credentials from this console" />
                <Alert severity="info" variant="outlined">
                  Role-based access is enforced platform-wide (Administrator required to change this policy, activate workflows, or
                  create/delete workflows) — the same convention every AgenticOS module uses, not a separate n8n-specific role system.
                </Alert>
              </Stack>
            </Box>
          )}

          {tab === 'connection' && (
            <Box>
              <SectionHeader icon={StorageIcon} title="Connection" description="The real n8n instance this workspace is governed against." />
              <Stack spacing={2} sx={{ maxWidth: 480 }}>
                <TextField label="Base URL" value={connection?.baseUrl || 'Not configured'} disabled fullWidth />
                <Stack direction="row" spacing={1}>
                  <Button variant="outlined" startIcon={<RefreshIcon />} disabled={testing} onClick={() => void testConnection()}>
                    {testing ? 'Testing…' : 'Test Connection'}
                  </Button>
                  <Button variant="outlined" onClick={() => setConnectOpen(true)}>
                    {connection?.baseUrl ? 'Reconnect' : 'Connect'}
                  </Button>
                </Stack>
                {connectionStatus !== 'unknown' && (
                  <Alert severity={connectionStatus === 'connected' ? 'success' : 'error'}>
                    {connectionStatus === 'connected' ? 'Connection verified against the live n8n API.' : 'Could not reach n8n with the stored credentials.'}
                  </Alert>
                )}
              </Stack>
            </Box>
          )}

          {tab === 'audit' && (
            <Box>
              <Stack direction="row" justifyContent="space-between" alignItems="center" sx={{ mb: 2 }}>
                <SectionHeader icon={SecurityIcon} title="Audit Log" description="Every governance action taken on this instance, in real time." />
                <Button size="small" startIcon={<RefreshIcon />} onClick={() => void onRefreshAudit()}>
                  Refresh
                </Button>
              </Stack>
              {loadingAudit ? (
                <Skeleton variant="rounded" height={160} />
              ) : auditEvents.length === 0 ? (
                <EmptyState icon={SecurityIcon} title="No audit events yet" description="Governance actions on this instance will appear here as they happen." dense />
              ) : (
                <Stack spacing={1}>
                  {auditEvents.map((event) => (
                    <Card key={event.id} variant="outlined" sx={{ p: 1.5 }}>
                      <Stack direction="row" justifyContent="space-between" alignItems="flex-start" spacing={2}>
                        <Box>
                          <Stack direction="row" spacing={1} alignItems="center">
                            <Typography sx={{ fontWeight: 600 }}>{event.action}</Typography>
                            <Chip size="small" label={event.severity} color={AUDIT_SEVERITY_COLOR[event.severity]} variant="outlined" />
                            {event.resourceName && <Chip size="small" label={event.resourceName} variant="outlined" />}
                          </Stack>
                          <Typography variant="body2" sx={{ color: 'text.secondary' }}>
                            {event.description}
                          </Typography>
                          <Typography variant="caption" sx={{ color: 'text.disabled' }}>
                            {event.actorName} · {new Date(event.timestamp).toLocaleString()}
                          </Typography>
                        </Box>
                        {event.severity === 'critical' ? <ErrorOutlineIcon color="error" fontSize="small" /> : <CheckCircleIcon color={event.severity === 'warning' ? 'warning' : 'success'} fontSize="small" />}
                      </Stack>
                    </Card>
                  ))}
                </Stack>
              )}
            </Box>
          )}
        </CardContent>
      </Card>

      <Card sx={{ borderStyle: 'dashed' }} variant="outlined">
        <CardContent>
          <Typography variant="caption" sx={{ color: 'text.secondary' }}>
            AgenticOS Secret Manager → n8n credential → workflow. Credential secrets are never accepted or displayed in this console —
            see the Integrations tab.
          </Typography>
        </CardContent>
      </Card>

      <Dialog open={connectOpen} onClose={() => !connecting && setConnectOpen(false)} maxWidth="sm" fullWidth>
        <DialogTitle>{connection?.baseUrl ? 'Reconnect n8n' : 'Connect n8n'}</DialogTitle>
        <DialogContent>
          <Stack spacing={2} sx={{ mt: 1 }}>
            <Alert severity="info" variant="outlined">
              AgenticOS verifies this instance URL / API key live before saving it.
            </Alert>
            {connectError && <Alert severity="error">{connectError}</Alert>}
            <TextField label="Instance URL" fullWidth value={baseUrl} placeholder="http://localhost:5678" onChange={(e) => setBaseUrl(e.target.value)} required autoFocus />
            <TextField label="Management API Key" fullWidth type="password" value={apiKey} placeholder="Optional — required for workflow management" onChange={(e) => setApiKey(e.target.value)} />
          </Stack>
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setConnectOpen(false)} disabled={connecting}>
            Cancel
          </Button>
          <Button variant="contained" onClick={() => void connect()} disabled={connecting || !baseUrl.trim()}>
            {connecting ? 'Verifying…' : 'Connect'}
          </Button>
        </DialogActions>
      </Dialog>
    </Stack>
  );
}
