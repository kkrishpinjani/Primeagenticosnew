'use client';

/**
 * Embedded Dify AI Application Studio (Sprint 20).
 *
 * Composition root only — `useDify` owns every fetch and mutation, and each
 * panel (dashboard, catalog, studio, knowledge, executions, governance) is a
 * self-contained component. Tabbed rather than one long scroll, same
 * decision every prior sprint's dashboard made (see `app/marketplace/page.tsx`).
 *
 * Dify is a labelled, first-class workspace inside AgenticOS — not a
 * separate product users leave the platform to reach. Every application here
 * is a real connection to Dify Cloud or a self-hosted instance, invoked
 * through the platform's own identity, governance and observability layers.
 */

import * as React from 'react';
import { Alert, Box, Button, Card, Chip, CircularProgress, Divider, Grid, Stack, Tab, Tabs, Typography } from '@mui/material';
import AssessmentIcon from '@mui/icons-material/Assessment';
import AutoAwesomeIcon from '@mui/icons-material/AutoAwesome';
import DashboardIcon from '@mui/icons-material/Dashboard';
import HubIcon from '@mui/icons-material/Hub';
import MenuBookIcon from '@mui/icons-material/MenuBook';
import PlayCircleIcon from '@mui/icons-material/PlayCircle';
import RefreshIcon from '@mui/icons-material/Refresh';
import SecurityIcon from '@mui/icons-material/Security';

import PageHeader from '@/components/common/PageHeader';
import { ErrorState } from '@/components/common/StateViews';
import AppShell from '@/components/layout/AppShell';
import DifyAppCatalog from '@/components/dify/DifyAppCatalog';
import DifyDashboard from '@/components/dify/DifyDashboard';
import DifyExecutions from '@/components/dify/DifyExecutions';
import DifyGovernance from '@/components/dify/DifyGovernance';
import DifyKnowledge from '@/components/dify/DifyKnowledge';
import DifyStudio from '@/components/dify/DifyStudio';
import { useDify } from '@/hooks/useDify';

type TabKey = 'dashboard' | 'apps' | 'studio' | 'knowledge' | 'executions' | 'governance';

export default function DifyPage() {
  const [tab, setTab] = React.useState<TabKey>('dashboard');
  const dify = useDify();

  React.useEffect(() => {
    if (tab === 'governance' && dify.selectedApp) {
      void dify.loadGovernanceConfig(dify.selectedApp.appId);
      void dify.refreshAuditLog(dify.selectedApp.appId);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tab, dify.selectedApp?.appId]);

  if (dify.error && !dify.loading && !dify.dashboard) {
    return (
      <AppShell>
        <ErrorState description={dify.error} onRetry={() => void dify.refresh()} />
      </AppShell>
    );
  }

  const cards: Array<{ label: string; value: string | number; sub: string; icon: typeof AutoAwesomeIcon; tone: 'primary' | 'success' | 'warning' | 'secondary'; to: TabKey }> = [
    { label: 'Applications', value: dify.apps.length, sub: `${dify.dashboard?.publishedApps ?? 0} published`, icon: AutoAwesomeIcon, tone: 'primary', to: 'apps' },
    { label: 'Executions', value: (dify.dashboard?.totalExecutions ?? 0).toLocaleString(), sub: `${(dify.dashboard?.successRate ?? 0).toFixed(1)}% success`, icon: PlayCircleIcon, tone: 'success', to: 'executions' },
    { label: 'Knowledge Bases', value: dify.knowledgeBases.length, sub: 'real Dify datasets', icon: MenuBookIcon, tone: 'secondary', to: 'knowledge' },
    { label: 'Governance', value: dify.dashboard?.governanceApproved ?? 0, sub: `${dify.dashboard?.governancePending ?? 0} pending review`, icon: SecurityIcon, tone: 'warning', to: 'governance' },
  ];

  return (
    <AppShell>
      <Stack spacing={4}>
        <PageHeader
          title="Dify"
          subtitle="AI application, workflow and RAG development — embedded inside the enterprise AI platform, governed by it."
          actions={
            <>
              <Chip icon={<HubIcon />} label="Embedded Runtime" color="primary" variant="outlined" />
              <Button startIcon={<RefreshIcon />} disabled={dify.loading || dify.refreshing} onClick={() => void dify.refresh()}>
                Refresh
              </Button>
            </>
          }
        />

        {dify.error && <Alert severity="error">{dify.error}</Alert>}

        {dify.loading ? (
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
                <Tab value="apps" icon={<AutoAwesomeIcon />} iconPosition="start" label="Applications" />
                <Tab value="studio" icon={<PlayCircleIcon />} iconPosition="start" label="Studio" />
                <Tab value="knowledge" icon={<MenuBookIcon />} iconPosition="start" label="Knowledge" />
                <Tab value="executions" icon={<AssessmentIcon />} iconPosition="start" label="Executions" />
                <Tab value="governance" icon={<SecurityIcon />} iconPosition="start" label="Governance" />
              </Tabs>
              <Divider />

              <Box sx={{ p: { xs: 1.5, md: 2.5 } }}>
                {tab === 'dashboard' && <DifyDashboard dashboard={dify.dashboard} apps={dify.apps} executions={dify.executions} loading={dify.loading} />}

                {tab === 'apps' && (
                  <DifyAppCatalog
                    apps={dify.apps}
                    loading={dify.refreshing && dify.apps.length === 0}
                    selectedApp={dify.selectedApp}
                    onSelect={dify.selectApp}
                    onConnect={dify.connectApp}
                    onPublish={dify.publishApp}
                    onDisable={dify.disableApp}
                    onDelete={dify.deleteApp}
                  />
                )}

                {tab === 'studio' && (
                  <DifyStudio app={dify.selectedApp} models={dify.models} invoking={dify.invoking} invocation={dify.invocation} onInvoke={dify.invoke} onClearInvocation={dify.clearInvocation} />
                )}

                {tab === 'knowledge' && (
                  <DifyKnowledge
                    knowledgeBases={dify.knowledgeBases}
                    loading={dify.refreshing && dify.knowledgeBases.length === 0}
                    onCreate={dify.createKnowledgeBase}
                    onDelete={dify.deleteKnowledgeBase}
                    fetchDocuments={dify.fetchDocuments}
                    onUploadDocument={dify.uploadDocument}
                    onDeleteDocument={dify.deleteDocument}
                    onTestRetrieval={dify.testRetrieval}
                  />
                )}

                {tab === 'executions' && (
                  <DifyExecutions executions={dify.executions} loading={dify.loadingExecutions} onStop={dify.stopExecution} />
                )}

                {tab === 'governance' && (
                  <DifyGovernance
                    app={dify.selectedApp}
                    config={dify.governanceConfig}
                    loading={dify.loadingGovernance}
                    models={dify.models}
                    auditEvents={dify.auditEvents}
                    loadingAudit={dify.loadingAudit}
                    onSave={(config) => dify.saveGovernanceConfig(dify.selectedApp!.appId, config)}
                    onTestConnection={() => dify.testConnection(dify.selectedApp!.appId)}
                    onRotateKey={(key) => dify.rotateKey(dify.selectedApp!.appId, key)}
                    onDisableApp={() => dify.disableApp(dify.selectedApp!.appId).then(() => undefined)}
                    onRefreshAudit={() => dify.refreshAuditLog(dify.selectedApp?.appId)}
                  />
                )}
              </Box>
            </Card>
          </>
        )}

        <Divider />
        <Stack direction={{ xs: 'column', sm: 'row' }} justifyContent="space-between" spacing={1}>
          <Typography variant="caption" sx={{ color: 'text.secondary' }}>
            Dify runs as an embedded AI application runtime, connected to this platform&apos;s identity, models, knowledge, governance and observability layers.
          </Typography>
          <Stack direction="row" spacing={1}>
            <Chip size="small" icon={<HubIcon />} label="Runtime Connected" color="success" variant="outlined" />
            <Chip size="small" icon={<SecurityIcon />} label="Platform Governed" variant="outlined" />
          </Stack>
        </Stack>
      </Stack>
    </AppShell>
  );
}
