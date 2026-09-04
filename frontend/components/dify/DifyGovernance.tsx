'use client';

/**
 * Embedded Dify AI Application Studio — governance & control center (Sprint 20).
 *
 * Scoped to the selected application: connection health, execution policy,
 * model allow-list (from the platform's own Model Registry), security
 * controls, operational limits, and a real audit log — every entry written
 * by `dify_governance_service` the instant a real action happens, never
 * seeded sample history.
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
import ErrorOutlineIcon from '@mui/icons-material/ErrorOutline';
import LockIcon from '@mui/icons-material/Lock';
import PlayArrowIcon from '@mui/icons-material/PlayArrow';
import RefreshIcon from '@mui/icons-material/Refresh';
import SecurityIcon from '@mui/icons-material/Security';
import StorageIcon from '@mui/icons-material/Storage';
import VpnKeyIcon from '@mui/icons-material/VpnKey';
import WarningAmberIcon from '@mui/icons-material/WarningAmber';
import type { SvgIconComponent } from '@mui/icons-material';

import { EmptyState } from '@/components/common/StateViews';
import type { DifyApp, DifyAuditEvent, DifyConnectionTestResult, DifyGovernanceConfig, DifyModel } from '@/types/dify';

interface DifyGovernanceProps {
  app: DifyApp | null;
  config: DifyGovernanceConfig | null;
  loading?: boolean;
  models: DifyModel[];
  auditEvents: DifyAuditEvent[];
  loadingAudit?: boolean;
  onSave: (config: Omit<DifyGovernanceConfig, 'appId'>) => Promise<DifyGovernanceConfig>;
  onTestConnection: () => Promise<DifyConnectionTestResult>;
  onRotateKey: (apiKey: string) => Promise<void>;
  onDisableApp: () => Promise<void>;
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
          <Stack direction="row" justifyContent="space-between" alignItems="flex-start">
            <Box
              sx={(t) => ({
                width: 32,
                height: 32,
                borderRadius: 1.5,
                display: 'grid',
                placeItems: 'center',
                color: t.vars.palette[status].main,
                bgcolor: `rgba(${t.vars.palette[status].mainChannel} / 0.12)`,
              })}
            >
              <Icon sx={{ fontSize: 18 }} />
            </Box>
          </Stack>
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

const AUDIT_SEVERITY_COLOR: Record<DifyAuditEvent['severity'], 'default' | 'info' | 'warning' | 'error'> = {
  info: 'info',
  warning: 'warning',
  critical: 'error',
};

export default function DifyGovernance({ app, config, loading = false, models, auditEvents, loadingAudit = false, onSave, onTestConnection, onRotateKey, onDisableApp, onRefreshAudit }: DifyGovernanceProps) {
  const [draft, setDraft] = React.useState<Omit<DifyGovernanceConfig, 'appId'> | null>(config ? { ...config } : null);
  const [tab, setTab] = React.useState('policies');
  const [saving, setSaving] = React.useState(false);
  const [testing, setTesting] = React.useState(false);
  const [connectionStatus, setConnectionStatus] = React.useState<'unknown' | 'connected' | 'failed'>('unknown');
  const [rotateOpen, setRotateOpen] = React.useState(false);
  const [newKey, setNewKey] = React.useState('');
  const [rotating, setRotating] = React.useState(false);
  const [rotateError, setRotateError] = React.useState<string | null>(null);

  React.useEffect(() => {
    setDraft(config ? { ...config } : null);
  }, [config]);

  const update = <K extends keyof Omit<DifyGovernanceConfig, 'appId'>>(key: K, value: Omit<DifyGovernanceConfig, 'appId'>[K]) => {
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

  const rotate = async () => {
    if (!newKey.trim()) return;
    setRotating(true);
    setRotateError(null);
    try {
      await onRotateKey(newKey.trim());
      setRotateOpen(false);
      setNewKey('');
    } catch (err) {
      setRotateError(err instanceof Error ? err.message : 'The new key did not work.');
    } finally {
      setRotating(false);
    }
  };

  if (!app) {
    return (
      <Card>
        <CardContent>
          <EmptyState icon={AdminPanelSettingsIcon} title="Select an application" description="Choose a connected Dify application to view and edit its governance policy." />
        </CardContent>
      </Card>
    );
  }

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
                  Governance — {app.name}
                </Typography>
              </Stack>
              <Typography variant="body2" sx={{ color: 'text.secondary', mt: 0.5 }}>
                Control security, execution policy, models, access and operational limits for this application.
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
          title="Dify Connection"
          value={connectionStatus === 'connected' ? 'Connected' : connectionStatus === 'failed' ? 'Connection Failed' : 'Not Tested'}
          icon={StorageIcon}
          status={connectionStatus === 'connected' ? 'success' : connectionStatus === 'failed' ? 'error' : 'warning'}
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
          <Tab value="policies" label="Execution Policies" />
          <Tab value="models" label="Model Controls" />
          <Tab value="security" label="Security" />
          <Tab value="limits" label="Limits" />
          <Tab value="connection" label="Connection" />
          <Tab value="audit" label="Audit Log" />
        </Tabs>
        <Divider />
        <CardContent>
          {tab === 'policies' && (
            <Box>
              <SectionHeader icon={PlayArrowIcon} title="Execution Policies" description="Control whether — and when — this application is allowed to run." />
              <Stack spacing={2}>
                <FormControlLabel control={<Switch checked={draft.enabled} onChange={(e) => update('enabled', e.target.checked)} />} label="Application governed and enabled" />
                <TextField select label="Execution Policy" value={draft.executionPolicy} onChange={(e) => update('executionPolicy', e.target.value as DifyGovernanceConfig['executionPolicy'])} sx={{ maxWidth: 320 }}>
                  <MenuItem value="allow">Allow — runs immediately</MenuItem>
                  <MenuItem value="approval">Approval required in production</MenuItem>
                  <MenuItem value="blocked">Blocked — cannot be invoked</MenuItem>
                </TextField>
                <TextField select label="Environment" value={draft.environment} onChange={(e) => update('environment', e.target.value as DifyGovernanceConfig['environment'])} sx={{ maxWidth: 320 }}>
                  <MenuItem value="development">Development</MenuItem>
                  <MenuItem value="staging">Staging</MenuItem>
                  <MenuItem value="production">Production</MenuItem>
                </TextField>
                <FormControlLabel
                  control={<Switch checked={draft.requireApprovalForProduction} onChange={(e) => update('requireApprovalForProduction', e.target.checked)} />}
                  label="Require approval before running in production"
                />
              </Stack>
            </Box>
          )}

          {tab === 'models' && (
            <Box>
              <SectionHeader icon={StorageIcon} title="Model Controls" description="Models this application is permitted to call, sourced from the platform's Model Registry." />
              {models.length === 0 ? (
                <EmptyState icon={StorageIcon} title="No governed models registered" description="Register models in LLMOps to allow-list them here." dense />
              ) : (
                <Stack spacing={1}>
                  {models.map((model) => {
                    const allowed = draft.allowedModels.includes(model.name);
                    return (
                      <Card key={model.modelId} variant="outlined" sx={{ p: 1.5 }}>
                        <Stack direction="row" justifyContent="space-between" alignItems="center">
                          <Box>
                            <Typography sx={{ fontWeight: 600 }}>{model.name}</Typography>
                            <Typography variant="caption" sx={{ color: 'text.secondary' }}>
                              {model.provider || 'Unknown provider'} · {model.type}
                            </Typography>
                          </Box>
                          <Switch
                            checked={allowed}
                            onChange={(e) =>
                              update('allowedModels', e.target.checked ? [...draft.allowedModels, model.name] : draft.allowedModels.filter((m) => m !== model.name))
                            }
                          />
                        </Stack>
                      </Card>
                    );
                  })}
                </Stack>
              )}
            </Box>
          )}

          {tab === 'security' && (
            <Box>
              <SectionHeader icon={SecurityIcon} title="Security Controls" description="Data access and content-safety controls for this application's runs." />
              <Stack spacing={1.5}>
                <FormControlLabel control={<Switch checked={draft.piiProtection} onChange={(e) => update('piiProtection', e.target.checked)} />} label="PII protection" />
                <FormControlLabel control={<Switch checked={draft.auditLogging} onChange={(e) => update('auditLogging', e.target.checked)} />} label="Audit logging" />
                <FormControlLabel control={<Switch checked={draft.allowExternalKnowledge} onChange={(e) => update('allowExternalKnowledge', e.target.checked)} />} label="Allow external knowledge retrieval" />
                <FormControlLabel control={<Switch checked={draft.allowTools} onChange={(e) => update('allowTools', e.target.checked)} />} label="Allow tool use" />
                <FormControlLabel control={<Switch checked={draft.allowFileUpload} onChange={(e) => update('allowFileUpload', e.target.checked)} />} label="Allow file upload" />
                <FormControlLabel control={<Switch checked={draft.allowWebAccess} onChange={(e) => update('allowWebAccess', e.target.checked)} />} label="Allow outbound web access" />
                <Divider sx={{ my: 1 }} />
                <Button color="error" variant="outlined" startIcon={<ErrorOutlineIcon />} sx={{ alignSelf: 'flex-start' }} onClick={() => void onDisableApp()}>
                  Disable Application
                </Button>
              </Stack>
            </Box>
          )}

          {tab === 'limits' && (
            <Box>
              <SectionHeader icon={WarningAmberIcon} title="Operational Limits" description="Guardrails on concurrency, duration, and consumption." />
              <Stack spacing={3} sx={{ maxWidth: 480 }}>
                <Box>
                  <Typography variant="caption" sx={{ color: 'text.secondary' }}>
                    Max Concurrent Executions: {draft.maxConcurrentExecutions}
                  </Typography>
                  <Slider min={1} max={100} value={draft.maxConcurrentExecutions} onChange={(_, v) => update('maxConcurrentExecutions', v as number)} />
                </Box>
                <Box>
                  <Typography variant="caption" sx={{ color: 'text.secondary' }}>
                    Max Execution Duration: {draft.maxExecutionDuration}s
                  </Typography>
                  <Slider min={30} max={1800} step={30} value={draft.maxExecutionDuration} onChange={(_, v) => update('maxExecutionDuration', v as number)} />
                </Box>
                <TextField label="Daily Execution Limit" type="number" value={draft.dailyExecutionLimit} onChange={(e) => update('dailyExecutionLimit', Number(e.target.value))} />
                <TextField label="Monthly Token Limit" type="number" value={draft.monthlyTokenLimit} onChange={(e) => update('monthlyTokenLimit', Number(e.target.value))} />
                <TextField label="Retention (days)" type="number" value={draft.retentionDays} onChange={(e) => update('retentionDays', Number(e.target.value))} />
              </Stack>
            </Box>
          )}

          {tab === 'connection' && (
            <Box>
              <SectionHeader icon={VpnKeyIcon} title="Connection" description="This application's Dify Service API base URL and key." />
              <Stack spacing={2} sx={{ maxWidth: 480 }}>
                <TextField label="Base URL" value={app.baseUrl} disabled fullWidth />
                <Stack direction="row" spacing={1}>
                  <Button variant="outlined" startIcon={<RefreshIcon />} disabled={testing} onClick={() => void testConnection()}>
                    {testing ? 'Testing…' : 'Test Connection'}
                  </Button>
                  <Button variant="outlined" startIcon={<VpnKeyIcon />} onClick={() => setRotateOpen(true)}>
                    Rotate API Key
                  </Button>
                </Stack>
                {connectionStatus !== 'unknown' && (
                  <Alert severity={connectionStatus === 'connected' ? 'success' : 'error'}>
                    {connectionStatus === 'connected' ? 'Connection verified against the live Dify API.' : 'Could not reach Dify with the stored credentials.'}
                  </Alert>
                )}
              </Stack>
            </Box>
          )}

          {tab === 'audit' && (
            <Box>
              <Stack direction="row" justifyContent="space-between" alignItems="center" sx={{ mb: 2 }}>
                <SectionHeader icon={SecurityIcon} title="Audit Log" description="Every governance action taken on this application, in real time." />
                <Button size="small" startIcon={<RefreshIcon />} onClick={() => void onRefreshAudit()}>
                  Refresh
                </Button>
              </Stack>
              {loadingAudit ? (
                <Skeleton variant="rounded" height={160} />
              ) : auditEvents.length === 0 ? (
                <EmptyState icon={SecurityIcon} title="No audit events yet" description="Governance actions on this application will appear here as they happen." dense />
              ) : (
                <Stack spacing={1}>
                  {auditEvents.map((event) => (
                    <Card key={event.eventId} variant="outlined" sx={{ p: 1.5 }}>
                      <Stack direction="row" justifyContent="space-between" alignItems="flex-start" spacing={2}>
                        <Box>
                          <Stack direction="row" spacing={1} alignItems="center">
                            <Typography sx={{ fontWeight: 600 }}>{event.action}</Typography>
                            <Chip size="small" label={event.severity} color={AUDIT_SEVERITY_COLOR[event.severity]} variant="outlined" />
                          </Stack>
                          <Typography variant="body2" sx={{ color: 'text.secondary' }}>
                            {event.description}
                          </Typography>
                          <Typography variant="caption" sx={{ color: 'text.disabled' }}>
                            {event.actor} · {new Date(event.createdAt).toLocaleString()}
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

      <Dialog open={rotateOpen} onClose={() => !rotating && setRotateOpen(false)}>
        <DialogTitle>Rotate API Key</DialogTitle>
        <DialogContent>
          <Stack spacing={2} sx={{ mt: 1, minWidth: 360 }}>
            <Typography variant="body2" sx={{ color: 'text.secondary' }}>
              The new key is verified against Dify before it replaces the current one.
            </Typography>
            {rotateError && <Alert severity="error">{rotateError}</Alert>}
            <TextField label="New API Key" type="password" value={newKey} onChange={(e) => setNewKey(e.target.value)} fullWidth autoFocus />
          </Stack>
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setRotateOpen(false)} disabled={rotating}>
            Cancel
          </Button>
          <Button variant="contained" disabled={rotating || !newKey.trim()} onClick={() => void rotate()}>
            {rotating ? 'Verifying…' : 'Rotate Key'}
          </Button>
        </DialogActions>
      </Dialog>
    </Stack>
  );
}
