'use client';

import * as React from 'react';
import ApiIcon from '@mui/icons-material/Api';
import CheckCircleIcon from '@mui/icons-material/CheckCircle';
import GppMaybeIcon from '@mui/icons-material/GppMaybe';
import KeyIcon from '@mui/icons-material/Key';
import PlayArrowIcon from '@mui/icons-material/PlayArrow';
import PsychologyAltIcon from '@mui/icons-material/PsychologyAlt';
import SecurityIcon from '@mui/icons-material/Security';
import VerifiedUserIcon from '@mui/icons-material/VerifiedUser';
import {
  Alert,
  Box,
  Button,
  Card,
  CardContent,
  Chip,
  Divider,
  Grid,
  IconButton,
  LinearProgress,
  Paper,
  Stack,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableRow,
  TextField,
  Tooltip,
  Typography,
} from '@mui/material';

import { EmptyState } from '@/components/common/StateViews';
import type { GuardrailViolation, ModelApiSecurity, PromptFinding, PromptRisk, PromptScanResult } from '@/types/security';

interface PromptSecurityCenterProps {
  findings: PromptFinding[];
  risk: PromptRisk | null;
  piiFindings: PromptFinding[];
  modelApiSecurity: ModelApiSecurity | null;
  violations: GuardrailViolation[];
  onScanPrompt(prompt: string): Promise<PromptScanResult>;
  onResolveViolation(violationId: string): Promise<void>;
}

function severityColor(severity: string): 'default' | 'info' | 'warning' | 'error' {
  switch (severity) {
    case 'Critical':
    case 'High':
      return 'error';
    case 'Medium':
      return 'warning';
    case 'Low':
      return 'info';
    default:
      return 'default';
  }
}

function FindingsTable({ findings, emptyLabel }: { findings: PromptFinding[]; emptyLabel: string }) {
  if (findings.length === 0) {
    return <EmptyState title="No findings" description={emptyLabel} dense />;
  }
  return (
    <Table size="small">
      <TableHead>
        <TableRow>
          <TableCell>Category</TableCell>
          <TableCell>Severity</TableCell>
          <TableCell>Message</TableCell>
          <TableCell>Run</TableCell>
          <TableCell>Detected</TableCell>
        </TableRow>
      </TableHead>
      <TableBody>
        {findings.map((finding) => (
          <TableRow key={finding.eventId} hover>
            <TableCell>{finding.category}</TableCell>
            <TableCell>
              <Chip size="small" color={severityColor(finding.severity)} label={finding.severity} />
            </TableCell>
            <TableCell sx={{ maxWidth: 340 }}>
              <Typography variant="body2" noWrap title={finding.message}>
                {finding.message}
              </Typography>
            </TableCell>
            <TableCell>
              <Typography variant="caption" sx={{ fontFamily: 'monospace' }}>
                {finding.runId ?? '—'}
              </Typography>
            </TableCell>
            <TableCell>{new Date(finding.detectedAt).toLocaleString()}</TableCell>
          </TableRow>
        ))}
      </TableBody>
    </Table>
  );
}

export default function PromptSecurityCenter({
  findings,
  risk,
  piiFindings,
  modelApiSecurity,
  violations,
  onScanPrompt,
  onResolveViolation,
}: PromptSecurityCenterProps) {
  const [prompt, setPrompt] = React.useState('');
  const [scanning, setScanning] = React.useState(false);
  const [result, setResult] = React.useState<PromptScanResult | null>(null);
  const [resolving, setResolving] = React.useState<string | null>(null);

  async function runScan() {
    if (!prompt.trim()) return;
    setScanning(true);
    try {
      setResult(await onScanPrompt(prompt));
    } finally {
      setScanning(false);
    }
  }

  async function resolve(violationId: string) {
    setResolving(violationId);
    try {
      await onResolveViolation(violationId);
    } finally {
      setResolving(null);
    }
  }

  return (
    <Stack spacing={3}>
      <Box display="flex" justifyContent="space-between" alignItems="center">
        <Typography variant="h6">Prompt &amp; Model Security</Typography>
        <Chip icon={<PsychologyAltIcon />} label="Guardrail-backed detection" color="primary" />
      </Box>

      <Card>
        <CardContent>
          <Typography variant="h6">Scan a Prompt</Typography>
          <Divider sx={{ my: 2 }} />
          <Stack spacing={2}>
            <Typography variant="body2" color="text.secondary">
              Runs real text through the same regex/keyword guardrail scanner that inspects live agent and
              workflow runs — nothing here is simulated, and nothing is persisted; it's a what-if check.
            </Typography>
            <TextField
              multiline
              rows={4}
              fullWidth
              label="Prompt"
              value={prompt}
              onChange={(e) => setPrompt(e.target.value)}
            />
            <Box>
              <Button variant="contained" startIcon={<PlayArrowIcon />} disabled={scanning || !prompt.trim()} onClick={() => void runScan()}>
                {scanning ? 'Scanning…' : 'Scan Prompt'}
              </Button>
            </Box>
            {result && (
              <Alert severity={result.safe ? 'success' : 'warning'} icon={result.safe ? <CheckCircleIcon /> : <GppMaybeIcon />}>
                {result.safe ? (
                  'No prompt injection, jailbreak, toxicity, PII, or secret patterns detected.'
                ) : (
                  <Stack spacing={1}>
                    <Typography fontWeight={700}>{result.findings.length} finding(s):</Typography>
                    {result.findings.map((f, i) => (
                      <Stack key={i} direction="row" spacing={1} alignItems="center">
                        <Chip size="small" color={severityColor(f.severity)} label={f.severity} />
                        <Typography variant="body2">
                          {f.category} — {f.message}
                        </Typography>
                      </Stack>
                    ))}
                  </Stack>
                )}
              </Alert>
            )}
          </Stack>
        </CardContent>
      </Card>

      <Grid container spacing={2}>
        <Grid size={{ xs: 12, md: 4 }}>
          <Card sx={{ height: '100%' }}>
            <CardContent>
              <Stack spacing={1.5} alignItems="center" textAlign="center">
                <GppMaybeIcon color={risk && risk.riskScore < 60 ? 'error' : 'success'} sx={{ fontSize: 34 }} />
                <Typography variant="h3" fontWeight={800}>
                  {risk?.riskScore ?? 100}
                </Typography>
                <Typography variant="body2" color="text.secondary">
                  Prompt Risk Score
                </Typography>
                <LinearProgress
                  variant="determinate"
                  value={risk?.riskScore ?? 100}
                  color={risk && risk.riskScore < 60 ? 'error' : 'success'}
                  sx={{ width: '100%', height: 6, borderRadius: 3 }}
                />
              </Stack>
            </CardContent>
          </Card>
        </Grid>
        <Grid size={{ xs: 4, md: 2.67 }}>
          <Paper sx={{ p: 2.5, height: '100%' }}>
            <Typography variant="h5" fontWeight={700}>
              {risk?.injectionAttempts ?? 0}
            </Typography>
            <Typography variant="caption" color="text.secondary">
              Injection attempts (30d)
            </Typography>
          </Paper>
        </Grid>
        <Grid size={{ xs: 4, md: 2.67 }}>
          <Paper sx={{ p: 2.5, height: '100%' }}>
            <Typography variant="h5" fontWeight={700}>
              {risk?.jailbreakAttempts ?? 0}
            </Typography>
            <Typography variant="caption" color="text.secondary">
              Jailbreak attempts (30d)
            </Typography>
          </Paper>
        </Grid>
        <Grid size={{ xs: 4, md: 2.66 }}>
          <Paper sx={{ p: 2.5, height: '100%' }}>
            <Typography variant="h5" fontWeight={700}>
              {risk?.unresolvedViolations ?? 0}
            </Typography>
            <Typography variant="caption" color="text.secondary">
              Unresolved violations
            </Typography>
          </Paper>
        </Grid>
      </Grid>

      <Card>
        <CardContent>
          <Typography variant="h6">Prompt Injection &amp; Jailbreak Detection</Typography>
          <Divider sx={{ my: 2 }} />
          <FindingsTable findings={findings} emptyLabel="No prompt injection, jailbreak, or toxicity findings from the guardrail scanner." />
        </CardContent>
      </Card>

      <Card>
        <CardContent>
          <Typography variant="h6">Secrets &amp; PII Scanner</Typography>
          <Divider sx={{ my: 2 }} />
          <FindingsTable findings={piiFindings} emptyLabel="No PII, credential, or sensitive-data findings from the guardrail scanner." />
        </CardContent>
      </Card>

      <Card>
        <CardContent>
          <Typography variant="h6">Guardrail Violations</Typography>
          <Divider sx={{ my: 2 }} />
          {violations.length === 0 ? (
            <EmptyState title="No violations" description="Medium-severity-or-higher findings that need review or resolution appear here." dense />
          ) : (
            <Table size="small">
              <TableHead>
                <TableRow>
                  <TableCell>Rule</TableCell>
                  <TableCell>Severity</TableCell>
                  <TableCell>Action Taken</TableCell>
                  <TableCell>Trace</TableCell>
                  <TableCell>Status</TableCell>
                  <TableCell align="right">Actions</TableCell>
                </TableRow>
              </TableHead>
              <TableBody>
                {violations.map((v) => (
                  <TableRow key={v.violationId} hover>
                    <TableCell>{v.rule}</TableCell>
                    <TableCell>
                      <Chip size="small" color={severityColor(v.severity)} label={v.severity} />
                    </TableCell>
                    <TableCell>{v.actionTaken}</TableCell>
                    <TableCell>
                      <Typography variant="caption" sx={{ fontFamily: 'monospace' }}>
                        {v.traceId ?? '—'}
                      </Typography>
                    </TableCell>
                    <TableCell>
                      {v.resolved ? <Chip size="small" color="success" label="Resolved" /> : <Chip size="small" color="warning" label="Open" />}
                    </TableCell>
                    <TableCell align="right">
                      {!v.resolved && (
                        <Tooltip title="Resolve">
                          <span>
                            <IconButton
                              size="small"
                              color="success"
                              disabled={resolving === v.violationId}
                              onClick={() => void resolve(v.violationId)}
                            >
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
          <Typography variant="h6">Model &amp; API Security</Typography>
          <Divider sx={{ my: 2 }} />
          {!modelApiSecurity ? (
            <EmptyState title="No model/API data" dense />
          ) : (
            <Stack spacing={3}>
              <Grid container spacing={2}>
                <Grid size={{ xs: 6, md: 3 }}>
                  <Paper sx={{ p: 2 }}>
                    <Typography variant="h5" fontWeight={700}>
                      {modelApiSecurity.keysWithoutExpiry}
                    </Typography>
                    <Typography variant="caption" color="text.secondary">
                      Keys without expiry / {modelApiSecurity.totalApiKeys}
                    </Typography>
                  </Paper>
                </Grid>
                <Grid size={{ xs: 6, md: 3 }}>
                  <Paper sx={{ p: 2 }}>
                    <Typography variant="h5" fontWeight={700}>
                      {modelApiSecurity.staleKeys}
                    </Typography>
                    <Typography variant="caption" color="text.secondary">
                      Stale keys (90d+)
                    </Typography>
                  </Paper>
                </Grid>
                <Grid size={{ xs: 6, md: 3 }}>
                  <Paper sx={{ p: 2 }}>
                    <Typography variant="h5" fontWeight={700}>
                      {modelApiSecurity.failedDeployments}
                    </Typography>
                    <Typography variant="caption" color="text.secondary">
                      Failed deployments / {modelApiSecurity.totalDeployments}
                    </Typography>
                  </Paper>
                </Grid>
                <Grid size={{ xs: 6, md: 3 }}>
                  <Paper sx={{ p: 2 }}>
                    <Typography variant="h5" fontWeight={700}>
                      {modelApiSecurity.unevaluatedModels}
                    </Typography>
                    <Typography variant="caption" color="text.secondary">
                      Unevaluated models
                    </Typography>
                  </Paper>
                </Grid>
              </Grid>

              <Box>
                <Typography variant="subtitle2" gutterBottom>
                  <KeyIcon fontSize="small" sx={{ verticalAlign: 'middle', mr: 0.5 }} />
                  API Key Posture
                </Typography>
                {modelApiSecurity.apiKeys.length === 0 ? (
                  <EmptyState title="No API keys" dense />
                ) : (
                  <Table size="small">
                    <TableHead>
                      <TableRow>
                        <TableCell>Name</TableCell>
                        <TableCell>Expiry</TableCell>
                        <TableCell>Last Used</TableCell>
                        <TableCell>Status</TableCell>
                      </TableRow>
                    </TableHead>
                    <TableBody>
                      {modelApiSecurity.apiKeys.map((key) => (
                        <TableRow key={key.keyId} hover>
                          <TableCell>{key.name}</TableCell>
                          <TableCell>
                            {key.hasExpiry ? (
                              <Chip size="small" icon={<VerifiedUserIcon />} color="success" label="Expires" />
                            ) : (
                              <Chip size="small" color="warning" label="No expiry" />
                            )}
                          </TableCell>
                          <TableCell>{key.lastUsedAt ? new Date(key.lastUsedAt).toLocaleDateString() : 'Never'}</TableCell>
                          <TableCell>
                            {key.revoked ? (
                              <Chip size="small" label="Revoked" />
                            ) : key.stale ? (
                              <Chip size="small" color="warning" label="Stale" />
                            ) : (
                              <Chip size="small" color="success" label="Active" />
                            )}
                          </TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                )}
              </Box>

              <Box>
                <Typography variant="subtitle2" gutterBottom>
                  <ApiIcon fontSize="small" sx={{ verticalAlign: 'middle', mr: 0.5 }} />
                  Model Deployment Posture
                </Typography>
                {modelApiSecurity.deployments.length === 0 ? (
                  <EmptyState title="No deployments" dense />
                ) : (
                  <Table size="small">
                    <TableHead>
                      <TableRow>
                        <TableCell>Model</TableCell>
                        <TableCell>Target</TableCell>
                        <TableCell>Status</TableCell>
                        <TableCell>Governance</TableCell>
                        <TableCell>Evaluated</TableCell>
                      </TableRow>
                    </TableHead>
                    <TableBody>
                      {modelApiSecurity.deployments.map((deployment) => (
                        <TableRow key={deployment.deploymentId} hover>
                          <TableCell>{deployment.modelName}</TableCell>
                          <TableCell>{deployment.target}</TableCell>
                          <TableCell>
                            <Chip size="small" color={deployment.status === 'Failed' ? 'error' : 'default'} label={deployment.status} />
                          </TableCell>
                          <TableCell>
                            {deployment.pendingApproval ? (
                              <Chip size="small" color="warning" label="Pending approval" />
                            ) : (
                              <Chip size="small" color="success" label="Approved" />
                            )}
                          </TableCell>
                          <TableCell>
                            {deployment.evaluated ? (
                              <Chip size="small" icon={<SecurityIcon />} color="success" label="Evaluated" />
                            ) : (
                              <Chip size="small" color="warning" label="Unverified" />
                            )}
                          </TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                )}
              </Box>
            </Stack>
          )}
        </CardContent>
      </Card>
    </Stack>
  );
}
