'use client';

/**
 * LLMOps Center (Sprint 8).
 *
 * Composition root only — `useLLMOps` owns every fetch and mutation, and each
 * panel (registry, deployment, experiments, datasets, prompts, evaluation) is
 * a self-contained component. Tabbed rather than one long scroll, same
 * decision the Sprint 7 Integration Hub made: six panels stacked vertically
 * meant scrolling past five of them to reach the one you wanted. Each summary
 * card doubles as a shortcut into its tab.
 */

import * as React from 'react';
import { Alert, Box, Button, Card, CircularProgress, Divider, Grid, Skeleton, Stack, Tab, Tabs, Typography } from '@mui/material';
import AssessmentIcon from '@mui/icons-material/Assessment';
import DatasetIcon from '@mui/icons-material/Dataset';
import HistoryIcon from '@mui/icons-material/History';
import RefreshIcon from '@mui/icons-material/Refresh';
import RocketLaunchIcon from '@mui/icons-material/RocketLaunch';
import ScienceIcon from '@mui/icons-material/Science';
import SmartToyIcon from '@mui/icons-material/SmartToy';

import PageHeader from '@/components/common/PageHeader';
import { ErrorState } from '@/components/common/StateViews';
import DatasetManager from '@/components/llmops/DatasetManager';
import ExperimentTracker from '@/components/llmops/ExperimentTracker';
import ModelDeployment from '@/components/llmops/ModelDeployment';
import ModelEvaluation from '@/components/llmops/ModelEvaluation';
import ModelRegistry from '@/components/llmops/ModelRegistry';
import PromptVersioning from '@/components/llmops/PromptVersioning';
import AppShell from '@/components/layout/AppShell';
import { useLLMOps } from '@/hooks/useLLMOps';

type TabKey = 'models' | 'deployments' | 'experiments' | 'datasets' | 'prompts' | 'evaluation';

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
  value: number;
  sub: string;
  icon: typeof SmartToyIcon;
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

function LLMOpsContent() {
  const [tab, setTab] = React.useState<TabKey>('models');

  const {
    dashboard,
    models,
    deployments,
    experiments,
    datasets,
    promptTemplates,
    evaluations,
    benchmarks,
    gpuResources,
    loading,
    saving,
    error,
    refresh,
    registerModel,
    updateModel,
    deleteModel,
    deployModel,
    restartDeployment,
    stopDeployment,
    deleteDeployment,
    createExperiment,
    stopExperiment,
    uploadDataset,
    updateDataset,
    deleteDataset,
    createPromptTemplate,
    runEvaluation,
  } = useLLMOps();

  if (error && !loading && !dashboard) {
    return (
      <AppShell>
        <ErrorState description={error} onRetry={() => void refresh()} />
      </AppShell>
    );
  }

  const cards: { label: string; value: number; sub: string; icon: typeof SmartToyIcon; tone: 'primary' | 'success' | 'warning' | 'secondary'; to: TabKey }[] = [
    { label: 'Registered Models', value: dashboard?.registeredModels ?? 0, sub: `${models.length} loaded`, icon: SmartToyIcon, tone: 'primary', to: 'models' },
    { label: 'Deployments', value: dashboard?.activeDeployments ?? 0, sub: `${deployments.length} total`, icon: RocketLaunchIcon, tone: 'success', to: 'deployments' },
    { label: 'Experiments', value: dashboard?.runningExperiments ?? 0, sub: `${experiments.length} total`, icon: ScienceIcon, tone: 'warning', to: 'experiments' },
    { label: 'Datasets', value: dashboard?.datasets ?? 0, sub: `${datasets.length} total`, icon: DatasetIcon, tone: 'secondary', to: 'datasets' },
  ];

  return (
    <AppShell>
      <Stack spacing={4}>
        <PageHeader
          title="LLMOps Center"
          subtitle="Model registry, deployments, experiments, datasets, prompt versioning and evaluation"
          actions={
            <Button startIcon={<RefreshIcon />} disabled={loading || saving} onClick={() => void refresh()}>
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
                <Grid key={card.label} size={{ xs: 6, sm: 3 }}>
                  <SummaryCard
                    label={card.label}
                    value={card.value}
                    sub={card.sub}
                    icon={card.icon}
                    tone={card.tone}
                    loading={false}
                    onClick={() => setTab(card.to)}
                  />
                </Grid>
              ))}
            </Grid>

            <Divider />

            <Card>
              <Tabs
                value={tab}
                onChange={(_, value) => setTab(value)}
                variant="scrollable"
                scrollButtons="auto"
                sx={{ px: 1 }}
              >
                <Tab value="models" icon={<SmartToyIcon />} iconPosition="start" label="Model Registry" />
                <Tab value="deployments" icon={<RocketLaunchIcon />} iconPosition="start" label="Deployment" />
                <Tab value="experiments" icon={<ScienceIcon />} iconPosition="start" label="Experiments" />
                <Tab value="datasets" icon={<DatasetIcon />} iconPosition="start" label="Datasets" />
                <Tab value="prompts" icon={<HistoryIcon />} iconPosition="start" label="Prompts" />
                <Tab value="evaluation" icon={<AssessmentIcon />} iconPosition="start" label="Evaluation" />
              </Tabs>
              <Divider />

              <Box sx={{ p: { xs: 1.5, md: 2.5 } }}>
                {tab === 'models' && (
                  <ModelRegistry models={models} onRegister={registerModel} onUpdate={updateModel} onDelete={deleteModel} />
                )}

                {tab === 'deployments' && (
                  <ModelDeployment
                    models={models}
                    deployments={deployments}
                    gpuResources={gpuResources}
                    onDeploy={deployModel}
                    onRestart={restartDeployment}
                    onStop={stopDeployment}
                    onDelete={deleteDeployment}
                  />
                )}

                {tab === 'experiments' && (
                  <ExperimentTracker
                    experiments={experiments}
                    models={models}
                    datasets={datasets}
                    onCreate={createExperiment}
                    onStop={stopExperiment}
                  />
                )}

                {tab === 'datasets' && (
                  <DatasetManager datasets={datasets} onUpload={uploadDataset} onUpdate={updateDataset} onDelete={deleteDataset} />
                )}

                {tab === 'prompts' && (
                  <PromptVersioning templates={promptTemplates} onCreateTemplate={createPromptTemplate} />
                )}

                {tab === 'evaluation' && (
                  <ModelEvaluation
                    models={models}
                    datasets={datasets}
                    evaluations={evaluations}
                    benchmarks={benchmarks}
                    onRunEvaluation={runEvaluation}
                  />
                )}
              </Box>
            </Card>
          </>
        )}
      </Stack>
    </AppShell>
  );
}

export default function LLMOpsPage() {
  return <LLMOpsContent />;
}
