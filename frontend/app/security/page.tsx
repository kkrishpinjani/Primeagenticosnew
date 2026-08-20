'use client';

/**
 * AI Security Operations (AISecOps) (Sprint 14).
 *
 * Composition root only — `useSecurity` owns every fetch and mutation, and
 * each panel (dashboard, prompt security, runtime threats, policies,
 * incidents, reports) is a self-contained component. Tabbed rather than one
 * long scroll, same decision every prior sprint's dashboard made.
 */

import * as React from 'react';
import { Alert, Badge, Box, Button, Card, CircularProgress, Divider, Stack, Tab, Tabs } from '@mui/material';
import AssessmentIcon from '@mui/icons-material/Assessment';
import DashboardIcon from '@mui/icons-material/Dashboard';
import GavelIcon from '@mui/icons-material/Gavel';
import PsychologyAltIcon from '@mui/icons-material/PsychologyAlt';
import RefreshIcon from '@mui/icons-material/Refresh';
import ReportProblemIcon from '@mui/icons-material/ReportProblem';
import SpeedIcon from '@mui/icons-material/Speed';

import PageHeader from '@/components/common/PageHeader';
import { ErrorState } from '@/components/common/StateViews';
import AppShell from '@/components/layout/AppShell';
import PromptSecurityCenter from '@/components/security/PromptSecurityCenter';
import RuntimeThreatCenter from '@/components/security/RuntimeThreatCenter';
import SecurityDashboard from '@/components/security/SecurityDashboard';
import SecurityIncidentCenter from '@/components/security/SecurityIncidentCenter';
import SecurityPolicyManager from '@/components/security/SecurityPolicyManager';
import SecurityReports from '@/components/security/SecurityReports';
import { useSecurity } from '@/hooks/useSecurity';

type TabKey = 'dashboard' | 'prompt' | 'runtime' | 'policies' | 'incidents' | 'reports';

function SecurityContent() {
  const [tab, setTab] = React.useState<TabKey>('dashboard');

  const {
    dashboard,
    promptFindings,
    promptRisk,
    piiFindings,
    modelApiSecurity,
    violations,
    runtimeAlerts,
    integrations,
    policies,
    incidents,
    reports,
    loading,
    refreshing,
    error,
    refresh,
    scanPrompt,
    resolveViolation,
    acknowledgeAlert,
    createPolicy,
    updatePolicy,
    deletePolicy,
    createIncident,
    updateIncident,
    deleteIncident,
    generateReport,
  } = useSecurity();

  if (error && !loading && !dashboard) {
    return (
      <AppShell>
        <ErrorState description={error} onRetry={() => void refresh()} />
      </AppShell>
    );
  }

  const activeAlerts = runtimeAlerts.filter((a) => !a.acknowledged).length;
  const openIncidents = incidents.filter((i) => i.status !== 'Remediated' && i.status !== 'Closed').length;

  return (
    <AppShell>
      <Stack spacing={4}>
        <PageHeader
          title="AI Security Operations Center"
          subtitle="Continuous protection for agents, prompts, models, MCP integrations, and runtime execution"
          actions={
            <Button startIcon={<RefreshIcon />} disabled={loading || refreshing} onClick={() => void refresh()}>
              Refresh
            </Button>
          }
        />

        {error && <Alert severity="error">{error}</Alert>}

        {loading ? (
          <Box py={8} display="flex" justifyContent="center">
            <CircularProgress />
          </Box>
        ) : (
          <Card>
            <Tabs value={tab} onChange={(_, value) => setTab(value)} variant="scrollable" scrollButtons="auto" sx={{ px: 1 }}>
              <Tab value="dashboard" icon={<DashboardIcon />} iconPosition="start" label="Security Dashboard" />
              <Tab value="prompt" icon={<PsychologyAltIcon />} iconPosition="start" label="Prompt &amp; Model Security" />
              <Tab
                value="runtime"
                icon={
                  <Badge badgeContent={activeAlerts} color="error">
                    <SpeedIcon />
                  </Badge>
                }
                iconPosition="start"
                label="Runtime Threats"
              />
              <Tab value="policies" icon={<GavelIcon />} iconPosition="start" label="Policy Center" />
              <Tab
                value="incidents"
                icon={
                  <Badge badgeContent={openIncidents} color="warning">
                    <ReportProblemIcon />
                  </Badge>
                }
                iconPosition="start"
                label="Incident Response"
              />
              <Tab value="reports" icon={<AssessmentIcon />} iconPosition="start" label="Reports" />
            </Tabs>
            <Divider />

            <Box sx={{ p: { xs: 1.5, md: 2.5 } }}>
              {tab === 'dashboard' && <SecurityDashboard dashboard={dashboard} />}

              {tab === 'prompt' && (
                <PromptSecurityCenter
                  findings={promptFindings}
                  risk={promptRisk}
                  piiFindings={piiFindings}
                  modelApiSecurity={modelApiSecurity}
                  violations={violations}
                  onScanPrompt={scanPrompt}
                  onResolveViolation={resolveViolation}
                />
              )}

              {tab === 'runtime' && (
                <RuntimeThreatCenter
                  alerts={runtimeAlerts}
                  mcpServers={integrations?.mcpServers ?? []}
                  connectors={integrations?.connectors ?? []}
                  onAcknowledge={acknowledgeAlert}
                />
              )}

              {tab === 'policies' && (
                <SecurityPolicyManager policies={policies} onCreate={createPolicy} onUpdate={updatePolicy} onDelete={deletePolicy} />
              )}

              {tab === 'incidents' && (
                <SecurityIncidentCenter
                  incidents={incidents}
                  onCreate={createIncident}
                  onUpdate={updateIncident}
                  onDelete={deleteIncident}
                />
              )}

              {tab === 'reports' && <SecurityReports reports={reports} onGenerate={generateReport} />}
            </Box>
          </Card>
        )}
      </Stack>
    </AppShell>
  );
}

export default function SecurityPage() {
  return <SecurityContent />;
}
