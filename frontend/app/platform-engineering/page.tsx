'use client';

/**
 * AI Platform Engineering & DevOps (Sprint 17).
 *
 * Route is `/platform-engineering`, not `/platform` — that path doesn't
 * exist yet, but the name is reserved by the Sprint 6/7 `platform.ts`
 * types/services (marketplace, admin) this module deliberately avoids
 * colliding with.
 *
 * Composition root only — `usePlatformEngineering` owns every fetch and
 * mutation, and each panel (dashboard, pipelines, GitOps, deployments,
 * Kubernetes, reports) is a self-contained component. Tabbed rather than
 * one long scroll, same decision every prior sprint's dashboard made.
 */

import * as React from 'react';
import { Alert, Box, Button, Card, CircularProgress, Divider, Grid, Skeleton, Stack, Tab, Tabs, Typography } from '@mui/material';
import AccountTreeIcon from '@mui/icons-material/AccountTree';
import AssessmentIcon from '@mui/icons-material/Assessment';
import CloudIcon from '@mui/icons-material/Cloud';
import HubIcon from '@mui/icons-material/Hub';
import RefreshIcon from '@mui/icons-material/Refresh';
import RocketLaunchIcon from '@mui/icons-material/RocketLaunch';
import StorageIcon from '@mui/icons-material/Storage';

import PageHeader from '@/components/common/PageHeader';
import { ErrorState } from '@/components/common/StateViews';
import AppShell from '@/components/layout/AppShell';
import DeploymentCenter from '@/components/platformEngineering/DeploymentCenter';
import GitOpsManager from '@/components/platformEngineering/GitOpsManager';
import KubernetesCenter from '@/components/platformEngineering/KubernetesCenter';
import PipelineCenter from '@/components/platformEngineering/PipelineCenter';
import PlatformDashboard from '@/components/platformEngineering/PlatformDashboard';
import PlatformReports from '@/components/platformEngineering/PlatformReports';
import { usePlatformEngineering } from '@/hooks/usePlatformEngineering';

type TabKey = 'dashboard' | 'pipelines' | 'gitops' | 'deployments' | 'kubernetes' | 'reports';

function SummaryCard({
  label,
  value,
  sub,
  icon: Icon,
  tone,
  loading,
  onClick,
}: {
  label: string;
  value: string | number;
  sub: string;
  icon: typeof CloudIcon;
  tone: 'primary' | 'success' | 'warning' | 'secondary';
  loading: boolean;
  onClick: () => void;
}) {
  return (
    <Card
      onClick={onClick}
      sx={(t) => ({
        p: 2,
        height: '100%',
        cursor: 'pointer',
        border: 1,
        borderColor: t.vars.palette.divider,
        transition: 'border-color 160ms ease',
        '&:hover': { borderColor: t.vars.palette[tone].main },
      })}
    >
      <Stack direction="row" justifyContent="space-between" alignItems="flex-start">
        <Typography variant="caption" sx={{ color: 'text.secondary', fontWeight: 600 }}>
          {label}
        </Typography>
        <Box
          sx={(t) => ({
            width: 32,
            height: 32,
            borderRadius: 1.5,
            display: 'grid',
            placeItems: 'center',
            color: t.vars.palette[tone].main,
            bgcolor: `rgba(${t.vars.palette[tone].mainChannel} / 0.1)`,
          })}
        >
          <Icon sx={{ fontSize: 18 }} />
        </Box>
      </Stack>
      {loading ? (
        <Skeleton variant="text" width={60} height={40} sx={{ mt: 0.5 }} />
      ) : (
        <Typography variant="h4" sx={{ fontWeight: 750, mt: 0.5, letterSpacing: '-0.02em' }}>
          {value}
        </Typography>
      )}
      <Typography variant="caption" sx={{ color: 'text.disabled' }}>
        {sub}
      </Typography>
    </Card>
  );
}

function PlatformEngineeringContent() {
  const [tab, setTab] = React.useState<TabKey>('dashboard');

  const {
    dashboard,
    pipelines,
    repositories,
    deployments,
    clusters,
    reports,
    loading,
    refreshing,
    error,
    refresh,
    createPipeline,
    deletePipeline,
    runPipeline,
    cancelPipeline,
    syncRepository,
    deploy,
    rollback,
    refreshCluster,
    generateReport,
  } = usePlatformEngineering();

  if (error && !loading && !dashboard) {
    return (
      <AppShell>
        <ErrorState description={error} onRetry={() => void refresh()} />
      </AppShell>
    );
  }

  const cards: { label: string; value: string | number; sub: string; icon: typeof CloudIcon; tone: 'primary' | 'success' | 'warning' | 'secondary'; to: TabKey }[] = [
    { label: 'Platform Health', value: `${dashboard?.platformHealthScore ?? 0}%`, sub: `${dashboard?.releaseFrequency ?? 0} releases / 30d`, icon: CloudIcon, tone: 'primary', to: 'dashboard' },
    { label: 'Deployments', value: dashboard?.activeDeployments ?? 0, sub: `${deployments.length} total`, icon: RocketLaunchIcon, tone: 'success', to: 'deployments' },
    { label: 'Pipelines', value: pipelines.length, sub: `${dashboard?.successfulPipelines ?? 0} succeeded`, icon: HubIcon, tone: 'secondary', to: 'pipelines' },
    { label: 'Repositories', value: repositories.length, sub: 'GitOps tracked', icon: AccountTreeIcon, tone: 'warning', to: 'gitops' },
    { label: 'Clusters', value: clusters.length, sub: `${dashboard?.healthyClusters ?? 0} healthy`, icon: StorageIcon, tone: 'primary', to: 'kubernetes' },
  ];

  return (
    <AppShell>
      <Stack spacing={4}>
        <PageHeader
          title="AI Platform Engineering"
          subtitle="CI/CD pipelines, GitOps synchronization, deployments, Kubernetes infrastructure, and platform operations"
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
          <>
            <Grid container spacing={2}>
              {cards.map((card) => (
                <Grid key={card.label} size={{ xs: 6, sm: 'grow' }}>
                  <SummaryCard label={card.label} value={card.value} sub={card.sub} icon={card.icon} tone={card.tone} loading={false} onClick={() => setTab(card.to)} />
                </Grid>
              ))}
            </Grid>

            <Divider />

            <Card>
              <Tabs value={tab} onChange={(_, value) => setTab(value)} variant="scrollable" scrollButtons="auto" sx={{ px: 1 }}>
                <Tab value="dashboard" icon={<CloudIcon />} iconPosition="start" label="Dashboard" />
                <Tab value="pipelines" icon={<HubIcon />} iconPosition="start" label="Pipelines" />
                <Tab value="gitops" icon={<AccountTreeIcon />} iconPosition="start" label="GitOps" />
                <Tab value="deployments" icon={<RocketLaunchIcon />} iconPosition="start" label="Deployments" />
                <Tab value="kubernetes" icon={<StorageIcon />} iconPosition="start" label="Kubernetes" />
                <Tab value="reports" icon={<AssessmentIcon />} iconPosition="start" label="Reports" />
              </Tabs>
              <Divider />

              <Box sx={{ p: { xs: 1.5, md: 2.5 } }}>
                {tab === 'dashboard' && (
                  <PlatformDashboard dashboard={dashboard} pipelines={pipelines} deployments={deployments} clusters={clusters} />
                )}

                {tab === 'pipelines' && (
                  <PipelineCenter pipelines={pipelines} onCreate={createPipeline} onDelete={deletePipeline} onRun={runPipeline} onCancel={cancelPipeline} />
                )}

                {tab === 'gitops' && <GitOpsManager repositories={repositories} onSync={syncRepository} />}

                {tab === 'deployments' && <DeploymentCenter deployments={deployments} onDeploy={deploy} onRollback={rollback} />}

                {tab === 'kubernetes' && <KubernetesCenter clusters={clusters} onRefresh={refreshCluster} />}

                {tab === 'reports' && <PlatformReports reports={reports} onGenerate={generateReport} />}
              </Box>
            </Card>
          </>
        )}
      </Stack>
    </AppShell>
  );
}

export default function PlatformEngineeringPage() {
  return <PlatformEngineeringContent />;
}
