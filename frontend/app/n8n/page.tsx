'use client';

/**
 * Embedded n8n Workflow Automation Studio (Sprint 21).
 *
 * Composition root only — `useN8n` owns every fetch and mutation, and each
 * panel (dashboard, catalogue, studio, executions, credentials, governance)
 * is a self-contained component. Tabbed rather than one long scroll, same
 * decision `app/dify/page.tsx` made.
 *
 * n8n is a labelled, first-class workspace inside AgenticOS — not a
 * separate product users leave the platform to reach. Every workflow here
 * runs on the real, connected n8n instance, invoked through the platform's
 * own identity, governance and observability layers. The full n8n editor
 * — for actually building node graphs — opens from "n8n Console" in the
 * sidebar, or from any workflow's "Edit in n8n Console" button, in a new
 * tab; this workspace stays the governed, native surface.
 */

import * as React from 'react';
import { Alert, Box, Button, Card, Chip, CircularProgress, Divider, Grid, Stack, Tab, Tabs, Typography } from '@mui/material';
import AccountTreeIcon from '@mui/icons-material/AccountTree';
import AdminPanelSettingsIcon from '@mui/icons-material/AdminPanelSettings';
import AssessmentIcon from '@mui/icons-material/Assessment';
import DashboardIcon from '@mui/icons-material/Dashboard';
import KeyIcon from '@mui/icons-material/Key';
import PlayCircleIcon from '@mui/icons-material/PlayCircle';
import RefreshIcon from '@mui/icons-material/Refresh';
import SecurityIcon from '@mui/icons-material/Security';
import StorefrontIcon from '@mui/icons-material/Storefront';

import PageHeader from '@/components/common/PageHeader';
import { ErrorState } from '@/components/common/StateViews';
import AppShell from '@/components/layout/AppShell';
import N8nCredentials from '@/components/n8n/N8nCredentials';
import N8nDashboard from '@/components/n8n/N8nDashboard';
import N8nExecutions from '@/components/n8n/N8nExecutions';
import N8nGovernance from '@/components/n8n/N8nGovernance';
import N8nStudio from '@/components/n8n/N8nStudio';
import N8nDemos from '@/components/n8n/N8nDemos';
import N8nTemplates from '@/components/n8n/N8nTemplates';
import N8nWorkflowCatalog from '@/components/n8n/N8nWorkflowCatalog';
import { useN8n } from '@/hooks/useN8n';
import type { N8nWorkflow } from '@/types/n8n';

type TabKey = 'dashboard' | 'demos' | 'workflows' | 'templates' | 'studio' | 'executions' | 'credentials' | 'governance';

const CONSOLE_URL = process.env.NEXT_PUBLIC_N8N_CONSOLE_URL ?? 'http://localhost:5678';

export default function N8nPage() {
  const [tab, setTab] = React.useState<TabKey>('demos');
  const n8n = useN8n();

  React.useEffect(() => {
    if (tab === 'governance') {
      void n8n.loadGovernancePolicy();
      void n8n.refreshAuditLog();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tab]);

  const openWorkflow = (workflow: N8nWorkflow) => {
    n8n.selectWorkflow(workflow);
    setTab('studio');
  };

  const viewLogs = (workflow: N8nWorkflow) => {
    n8n.selectWorkflow(workflow);
    void n8n.refreshExecutions(workflow.id);
    setTab('executions');
  };

  if (n8n.error && !n8n.loading && !n8n.dashboard) {
    return (
      <AppShell>
        <ErrorState description={n8n.error} onRetry={() => void n8n.refresh()} />
      </AppShell>
    );
  }

  const cards: Array<{ label: string; value: string | number; sub: string; icon: typeof AccountTreeIcon; tone: 'primary' | 'success' | 'warning' | 'secondary'; to: TabKey }> = [
    { label: 'Workflows', value: n8n.workflows.length, sub: `${n8n.dashboard?.activeWorkflows ?? 0} active`, icon: AccountTreeIcon, tone: 'primary', to: 'workflows' },
    { label: 'Executions Today', value: (n8n.dashboard?.executionsToday ?? 0).toLocaleString(), sub: `${(n8n.dashboard?.successRate ?? 0).toFixed(1)}% success`, icon: PlayCircleIcon, tone: 'success', to: 'executions' },
    { label: 'Integrations', value: n8n.credentials.length, sub: 'real n8n credentials', icon: KeyIcon, tone: 'secondary', to: 'credentials' },
    { label: 'Governance', value: n8n.governancePolicy?.enabled ?? true ? 'Enforced' : 'Disabled', sub: n8n.connection?.status === 'connected' ? 'Instance connected' : 'Instance disconnected', icon: SecurityIcon, tone: 'warning', to: 'governance' },
  ];

  return (
    <AppShell>
      <Stack spacing={4}>
        <PageHeader
          title="n8n"
          subtitle="Workflow automation and integration execution — embedded inside the enterprise AI platform, governed by it."
          actions={
            <>
              <Chip icon={<AccountTreeIcon />} label="Embedded Runtime" color="primary" variant="outlined" />
              <Button startIcon={<RefreshIcon />} disabled={n8n.loading || n8n.refreshing} onClick={() => void n8n.refresh()}>
                Refresh
              </Button>
            </>
          }
        />

        {n8n.error && <Alert severity="error">{n8n.error}</Alert>}

        {n8n.loading ? (
          <Box py={8} display="flex" justifyContent="center">
            <CircularProgress />
          </Box>
        ) : (
          <>
            <Grid container spacing={2}>
              {cards.map((card) => (
                <Grid key={card.label} size={{ xs: 6, sm: 'grow' }}>
                  <Card
                    onClick={() => setTab(card.to)}
                    sx={(t) => ({ p: 2, height: '100%', cursor: 'pointer', border: 1, borderColor: t.vars.palette.divider, transition: 'border-color 160ms ease', '&:hover': { borderColor: t.vars.palette[card.tone].main } })}
                  >
                    <Stack direction="row" justifyContent="space-between" alignItems="flex-start">
                      <Typography variant="caption" sx={{ color: 'text.secondary', fontWeight: 600 }}>
                        {card.label}
                      </Typography>
                      <Box sx={(t) => ({ width: 32, height: 32, borderRadius: 1.5, display: 'grid', placeItems: 'center', color: t.vars.palette[card.tone].main, bgcolor: `rgba(${t.vars.palette[card.tone].mainChannel} / 0.1)` })}>
                        <card.icon sx={{ fontSize: 18 }} />
                      </Box>
                    </Stack>
                    <Typography variant="h4" sx={{ fontWeight: 750, mt: 0.5, letterSpacing: '-0.02em' }}>
                      {card.value}
                    </Typography>
                    <Typography variant="caption" sx={{ color: 'text.disabled' }}>
                      {card.sub}
                    </Typography>
                  </Card>
                </Grid>
              ))}
            </Grid>

            <Divider />

            <Card>
              <Tabs value={tab} onChange={(_, v) => setTab(v)} variant="scrollable" scrollButtons="auto" sx={{ px: 1 }}>
                <Tab value="dashboard" icon={<DashboardIcon />} iconPosition="start" label="Dashboard" />
                <Tab value="demos" icon={<PlayCircleIcon />} iconPosition="start" label="Run Workflows" />
                <Tab value="workflows" icon={<AccountTreeIcon />} iconPosition="start" label="Workflows" />
                <Tab value="templates" icon={<StorefrontIcon />} iconPosition="start" label="Templates" />
                <Tab value="studio" icon={<PlayCircleIcon />} iconPosition="start" label="Studio" />
                <Tab value="executions" icon={<AssessmentIcon />} iconPosition="start" label="Executions" />
                <Tab value="credentials" icon={<KeyIcon />} iconPosition="start" label="Integrations" />
                <Tab value="governance" icon={<AdminPanelSettingsIcon />} iconPosition="start" label="Governance" />
              </Tabs>
              <Divider />

              <Box sx={{ p: { xs: 1.5, md: 2.5 } }}>
                {tab === 'dashboard' && <N8nDashboard dashboard={n8n.dashboard} workflows={n8n.workflows} executions={n8n.executions} loading={n8n.loading} />}

                {tab === 'workflows' && (
                  <N8nWorkflowCatalog
                    workflows={n8n.workflows}
                    loading={n8n.refreshing && n8n.workflows.length === 0}
                    connected={n8n.connection?.status === 'connected'}
                    selectedWorkflow={n8n.selectedWorkflow}
                    consoleUrl={CONSOLE_URL}
                    onSelect={n8n.selectWorkflow}
                    onCreate={n8n.createWorkflow}
                    onActivate={n8n.activateWorkflow}
                    onDeactivate={n8n.deactivateWorkflow}
                    onDelete={n8n.deleteWorkflow}
                    onRun={openWorkflow}
                    onViewLogs={viewLogs}
                  />
                )}

                {tab === 'demos' && <N8nDemos connected={n8n.connection?.status === 'connected'} />}

                {tab === 'templates' && (
                  <N8nTemplates connected={n8n.connection?.status === 'connected'} consoleUrl={CONSOLE_URL} onImported={() => void n8n.refresh()} />
                )}

                {tab === 'studio' && (
                  <N8nStudio
                    workflow={n8n.selectedWorkflow}
                    executing={n8n.executing}
                    lastResult={n8n.lastResult}
                    consoleUrl={CONSOLE_URL}
                    onExecute={n8n.executeWorkflow}
                    onClearResult={n8n.clearLastResult}
                  />
                )}

                {tab === 'executions' && (
                  <N8nExecutions
                    executions={n8n.executions}
                    loading={n8n.loadingExecutions}
                    onRetry={n8n.retryExecution}
                    onCancel={n8n.cancelExecution}
                    onFetchDetail={n8n.fetchExecutionDetail}
                  />
                )}

                {tab === 'credentials' && (
                  <N8nCredentials credentials={n8n.credentials} loading={n8n.refreshing && n8n.credentials.length === 0} consoleUrl={CONSOLE_URL} onTest={n8n.testCredential} onRotate={n8n.rotateCredential} />
                )}

                {tab === 'governance' && (
                  <N8nGovernance
                    policy={n8n.governancePolicy}
                    loading={n8n.loadingGovernance}
                    connection={n8n.connection}
                    auditEvents={n8n.auditEvents}
                    loadingAudit={n8n.loadingAudit}
                    onSave={n8n.saveGovernancePolicy}
                    onTestConnection={n8n.testConnection}
                    onUpdateConnection={n8n.updateConnection}
                    onRefreshAudit={n8n.refreshAuditLog}
                  />
                )}
              </Box>
            </Card>
          </>
        )}

        <Divider />
        <Stack direction={{ xs: 'column', sm: 'row' }} justifyContent="space-between" spacing={1}>
          <Typography variant="caption" sx={{ color: 'text.secondary' }}>
            n8n runs as an embedded workflow automation engine, connected to this platform&apos;s identity, governance and observability
            layers — Dify reasons, n8n acts, AgenticOS governs both.
          </Typography>
          <Stack direction="row" spacing={1}>
            <Chip size="small" icon={<AccountTreeIcon />} label={n8n.connection?.status === 'connected' ? 'Runtime Connected' : 'Runtime Disconnected'} color={n8n.connection?.status === 'connected' ? 'success' : 'default'} variant="outlined" />
            <Chip size="small" icon={<SecurityIcon />} label="Platform Governed" variant="outlined" />
          </Stack>
        </Stack>
      </Stack>
    </AppShell>
  );
}
