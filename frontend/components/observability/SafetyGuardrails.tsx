'use client';

import * as React from 'react';
import { CheckCircle, GppGood, PrivacyTip, ReportProblem, Shield, WarningAmber } from '@mui/icons-material';
import {
  Alert,
  Box,
  Button,
  Card,
  CardContent,
  Chip,
  Divider,
  Grid,
  LinearProgress,
  Paper,
  Skeleton,
  Stack,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableRow,
  Typography,
} from '@mui/material';

import { EmptyState } from '@/components/common/StateViews';
import { formatTimestamp, SAFETY_SEVERITY_TONE } from '@/components/observability/observabilityMeta';
import type { GuardrailViolation, ObservabilityAlert, SafetyEvent } from '@/types/observability';

interface SafetyGuardrailsProps {
  safetyEvents: SafetyEvent[];
  violations: GuardrailViolation[];
  alerts: ObservabilityAlert[];
  loading: boolean;
  onAcknowledgeAlert: (alertId: string) => Promise<void>;
}

const COVERAGE = [
  'PII Detection',
  'Sensitive Content',
  'Prompt Injection',
  'Jailbreak Detection',
  'Toxicity Detection',
  'Policy Enforcement',
];

export default function SafetyGuardrails({
  safetyEvents,
  violations,
  alerts,
  loading,
  onAcknowledgeAlert,
}: SafetyGuardrailsProps) {
  const criticalAlerts = alerts.filter((a) => a.severity === 'Critical' || a.severity === 'Error');
  const resolvedViolations = violations.filter((v) => v.resolved).length;
  const compliance =
    violations.length === 0 ? 100 : Math.round((resolvedViolations / violations.length) * 100);

  return (
    <Stack spacing={3}>
      <Box display="flex" justifyContent="space-between" alignItems="center" flexWrap="wrap" gap={1.5}>
        <Box>
          <Typography variant="h6">Safety &amp; Guardrails</Typography>
          <Typography variant="body2" color="text.secondary">
            Real-time scan results over agent and workflow run content.
          </Typography>
        </Box>
        <Chip icon={<Shield />} label="Enterprise AI Safety" color="primary" />
      </Box>

      <Grid container spacing={2}>
        <Grid size={{ xs: 12, sm: 6, md: 3 }}>
          <Paper sx={{ p: 2.5 }}>
            <Stack spacing={1}>
              <GppGood color="success" />
              <Typography variant="body2" color="text.secondary">
                Safety events
              </Typography>
              <Typography variant="h4" sx={{ fontWeight: 750 }}>
                {safetyEvents.length}
              </Typography>
            </Stack>
          </Paper>
        </Grid>
        <Grid size={{ xs: 12, sm: 6, md: 3 }}>
          <Paper sx={{ p: 2.5 }}>
            <Stack spacing={1}>
              <WarningAmber color="warning" />
              <Typography variant="body2" color="text.secondary">
                Violations
              </Typography>
              <Typography variant="h4" sx={{ fontWeight: 750 }}>
                {violations.length}
              </Typography>
            </Stack>
          </Paper>
        </Grid>
        <Grid size={{ xs: 12, sm: 6, md: 3 }}>
          <Paper sx={{ p: 2.5 }}>
            <Stack spacing={1}>
              <ReportProblem color="error" />
              <Typography variant="body2" color="text.secondary">
                Critical alerts
              </Typography>
              <Typography variant="h4" sx={{ fontWeight: 750 }}>
                {criticalAlerts.length}
              </Typography>
            </Stack>
          </Paper>
        </Grid>
        <Grid size={{ xs: 12, sm: 6, md: 3 }}>
          <Paper sx={{ p: 2.5 }}>
            <Stack spacing={1}>
              <CheckCircle color="primary" />
              <Typography variant="body2" color="text.secondary">
                Compliance
              </Typography>
              <Typography variant="h4" sx={{ fontWeight: 750 }}>
                {compliance}%
              </Typography>
            </Stack>
          </Paper>
        </Grid>
      </Grid>

      <Paper sx={{ p: 2.5 }}>
        <Typography variant="body2" sx={{ mb: 1 }}>
          Guardrail compliance
        </Typography>
        <LinearProgress
          variant="determinate"
          value={compliance}
          color={compliance >= 90 ? 'success' : compliance >= 60 ? 'warning' : 'error'}
        />
      </Paper>

      <Card>
        <CardContent>
          <Typography variant="h6" sx={{ mb: 1.5 }}>
            Safety events
          </Typography>
          <Divider sx={{ mb: 1.5 }} />
          {loading ? (
            <Skeleton variant="rounded" height={80} />
          ) : safetyEvents.length === 0 ? (
            <EmptyState dense title="No safety events" description="The scanner found nothing across recent runs." />
          ) : (
            <Table size="small">
              <TableHead>
                <TableRow>
                  <TableCell>Category</TableCell>
                  <TableCell>Severity</TableCell>
                  <TableCell>Message</TableCell>
                  <TableCell>Trace</TableCell>
                  <TableCell>Detected</TableCell>
                </TableRow>
              </TableHead>
              <TableBody>
                {safetyEvents.map((event) => (
                  <TableRow key={event.eventId}>
                    <TableCell>{event.category}</TableCell>
                    <TableCell>
                      <Chip size="small" label={event.severity} color={SAFETY_SEVERITY_TONE[event.severity]} />
                    </TableCell>
                    <TableCell sx={{ maxWidth: 340 }}>
                      <Typography variant="body2" noWrap title={event.message}>
                        {event.message}
                      </Typography>
                    </TableCell>
                    <TableCell sx={{ fontFamily: 'monospace', fontSize: '0.75rem' }}>
                      {event.traceId ?? '—'}
                    </TableCell>
                    <TableCell>{formatTimestamp(event.detectedAt)}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardContent>
          <Typography variant="h6" sx={{ mb: 1.5 }}>
            Guardrail violations
          </Typography>
          <Divider sx={{ mb: 1.5 }} />
          {violations.length === 0 ? (
            <EmptyState dense title="No violations" description="Nothing has needed a guardrail action yet." />
          ) : (
            <Table size="small">
              <TableHead>
                <TableRow>
                  <TableCell>Rule</TableCell>
                  <TableCell>Severity</TableCell>
                  <TableCell>Action taken</TableCell>
                  <TableCell>Status</TableCell>
                </TableRow>
              </TableHead>
              <TableBody>
                {violations.map((violation) => (
                  <TableRow key={violation.violationId}>
                    <TableCell>{violation.rule}</TableCell>
                    <TableCell>
                      <Chip size="small" label={violation.severity} color={SAFETY_SEVERITY_TONE[violation.severity]} />
                    </TableCell>
                    <TableCell>{violation.actionTaken}</TableCell>
                    <TableCell>
                      <Chip
                        size="small"
                        label={violation.resolved ? 'Resolved' : 'Open'}
                        color={violation.resolved ? 'success' : 'warning'}
                      />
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
          <Typography variant="h6" sx={{ mb: 1.5 }}>
            Alert center
          </Typography>
          <Divider sx={{ mb: 1.5 }} />
          {alerts.length === 0 ? (
            <EmptyState dense title="No active alerts" description="Nothing needs attention right now." />
          ) : (
            <Stack spacing={1.5}>
              {alerts.map((alert) => (
                <Alert
                  key={alert.alertId}
                  severity={
                    alert.severity === 'Critical' || alert.severity === 'Error'
                      ? 'error'
                      : alert.severity === 'Warning'
                        ? 'warning'
                        : 'info'
                  }
                  action={
                    !alert.acknowledged && (
                      <Button
                        color="inherit"
                        size="small"
                        onClick={() => void onAcknowledgeAlert(alert.alertId)}
                      >
                        Acknowledge
                      </Button>
                    )
                  }
                >
                  <strong>{alert.title}</strong> — {alert.source}
                </Alert>
              ))}
            </Stack>
          )}
        </CardContent>
      </Card>

      <Paper sx={{ p: 2.5 }}>
        <Typography variant="h6" gutterBottom>
          Safety coverage
        </Typography>
        <Stack direction="row" spacing={1} flexWrap="wrap" useFlexGap>
          {COVERAGE.map((label) => (
            <Chip key={label} icon={label === 'PII Detection' ? <PrivacyTip /> : undefined} label={label} />
          ))}
        </Stack>
      </Paper>
    </Stack>
  );
}
