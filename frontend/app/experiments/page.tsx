'use client';

/**
 * AI Experimentation & Research Studio (Sprint 18).
 *
 * Route is `/experiments`, not `/research` — reserved for a possible future
 * knowledge-research module; the domain name in code is `research` because
 * `types/llmops.ts` already owns `Experiment` for its own concept.
 *
 * Composition root only — `useResearch` owns every fetch and mutation, and
 * each panel (dashboard, experiments, hyperparameters, prompts, A/B tests,
 * reports) is a self-contained component. Tabbed rather than one long
 * scroll, same decision every prior sprint's dashboard made.
 */

import * as React from 'react';
import { Alert, Box, Button, Card, CircularProgress, Divider, Grid, Skeleton, Stack, Tab, Tabs, Typography } from '@mui/material';
import AssessmentIcon from '@mui/icons-material/Assessment';
import BiotechIcon from '@mui/icons-material/Biotech';
import ChatIcon from '@mui/icons-material/Chat';
import RefreshIcon from '@mui/icons-material/Refresh';
import ScienceIcon from '@mui/icons-material/Science';
import TuneIcon from '@mui/icons-material/Tune';

import PageHeader from '@/components/common/PageHeader';
import { ErrorState } from '@/components/common/StateViews';
import AppShell from '@/components/layout/AppShell';
import ABTestingCenter from '@/components/experiments/ABTestingCenter';
import ExperimentCenter from '@/components/experiments/ExperimentCenter';
import ExperimentReports from '@/components/experiments/ExperimentReports';
import HyperparameterLab from '@/components/experiments/HyperparameterLab';
import PromptExperimentStudio from '@/components/experiments/PromptExperimentStudio';
import ResearchDashboard from '@/components/experiments/ResearchDashboard';
import { useResearch } from '@/hooks/useResearch';

type TabKey = 'dashboard' | 'experiments' | 'hyperparameters' | 'prompts' | 'abtests' | 'reports';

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
  icon: typeof ScienceIcon;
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

function ResearchStudioContent() {
  const [tab, setTab] = React.useState<TabKey>('dashboard');

  const {
    dashboard,
    experiments,
    runs,
    trials,
    promptVariants,
    datasetVersions,
    abTests,
    reports,
    loading,
    refreshing,
    error,
    refresh,
    createExperiment,
    runExperiment,
    archiveExperiment,
    logTrial,
    createABTest,
    runABTest,
    generateReport,
  } = useResearch();

  if (error && !loading && !dashboard) {
    return (
      <AppShell>
        <ErrorState description={error} onRetry={() => void refresh()} />
      </AppShell>
    );
  }

  const cards: { label: string; value: string | number; sub: string; icon: typeof ScienceIcon; tone: 'primary' | 'success' | 'warning' | 'secondary'; to: TabKey }[] = [
    { label: 'Experiments', value: experiments.length, sub: `${dashboard?.completedExperiments ?? 0} completed`, icon: ScienceIcon, tone: 'primary', to: 'experiments' },
    { label: 'Best Accuracy', value: `${dashboard?.bestAccuracy ?? 0}%`, sub: `${dashboard?.averageSuccessRate ?? 0}% success rate`, icon: TuneIcon, tone: 'success', to: 'dashboard' },
    { label: 'Prompt Variants', value: promptVariants.length, sub: `${datasetVersions.length} dataset(s)`, icon: ChatIcon, tone: 'secondary', to: 'prompts' },
    { label: 'A/B Tests', value: abTests.length, sub: `${dashboard?.activeABTests ?? 0} running`, icon: BiotechIcon, tone: 'warning', to: 'abtests' },
    { label: 'Reports', value: reports.length, sub: 'generated', icon: AssessmentIcon, tone: 'primary', to: 'reports' },
  ];

  return (
    <AppShell>
      <Stack spacing={4}>
        <PageHeader
          title="AI Experimentation & Research Studio"
          subtitle="Experiments, hyperparameter search, prompt variant comparison, A/B testing, and research reporting"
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
                <Tab value="dashboard" icon={<ScienceIcon />} iconPosition="start" label="Dashboard" />
                <Tab value="experiments" icon={<TuneIcon />} iconPosition="start" label="Experiments" />
                <Tab value="hyperparameters" icon={<TuneIcon />} iconPosition="start" label="Hyperparameters" />
                <Tab value="prompts" icon={<ChatIcon />} iconPosition="start" label="Prompts" />
                <Tab value="abtests" icon={<BiotechIcon />} iconPosition="start" label="A/B Tests" />
                <Tab value="reports" icon={<AssessmentIcon />} iconPosition="start" label="Reports" />
              </Tabs>
              <Divider />

              <Box sx={{ p: { xs: 1.5, md: 2.5 } }}>
                {tab === 'dashboard' && <ResearchDashboard dashboard={dashboard} experiments={experiments} abTests={abTests} />}

                {tab === 'experiments' && (
                  <ExperimentCenter experiments={experiments} runs={runs} onCreate={createExperiment} onRun={runExperiment} onArchive={archiveExperiment} />
                )}

                {tab === 'hyperparameters' && <HyperparameterLab trials={trials} experiments={experiments} onLog={logTrial} />}

                {tab === 'prompts' && <PromptExperimentStudio prompts={promptVariants} datasets={datasetVersions} />}

                {tab === 'abtests' && <ABTestingCenter tests={abTests} onCreate={createABTest} onRun={runABTest} />}

                {tab === 'reports' && <ExperimentReports reports={reports} onGenerate={generateReport} />}
              </Box>
            </Card>
          </>
        )}
      </Stack>
    </AppShell>
  );
}

export default function ResearchStudioPage() {
  return <ResearchStudioContent />;
}
