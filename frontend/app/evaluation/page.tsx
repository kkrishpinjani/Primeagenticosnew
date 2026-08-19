'use client';

/**
 * AI Evaluation & Benchmarking Center (Sprint 11).
 *
 * Composition root only — `useEvaluation` owns every fetch and mutation.
 * Tabbed for the same reason the Observability Center and LLMOps Center are:
 * six panels stacked vertically means scrolling past five of them to reach
 * the one you want. Each summary card doubles as a shortcut into its tab.
 */

import * as React from 'react';
import {
  Alert,
  Box,
  Button,
  Card,
  CircularProgress,
  Divider,
  Grid,
  Skeleton,
  Stack,
  Tab,
  Tabs,
  Typography,
} from '@mui/material';
import AssessmentIcon from '@mui/icons-material/Assessment';
import DatasetIcon from '@mui/icons-material/Dataset';
import EmojiEventsIcon from '@mui/icons-material/EmojiEvents';
import PlayCircleIcon from '@mui/icons-material/PlayCircle';
import RefreshIcon from '@mui/icons-material/Refresh';
import TrendingUpIcon from '@mui/icons-material/TrendingUp';
import WarningAmberIcon from '@mui/icons-material/WarningAmber';

import AppShell from '@/components/layout/AppShell';
import PageHeader from '@/components/common/PageHeader';
import { ErrorState } from '@/components/common/StateViews';
import EvaluationDatasetManager from '@/components/evaluation/EvaluationDatasetManager';
import EvaluationRunner from '@/components/evaluation/EvaluationRunner';
import ModelComparison from '@/components/evaluation/ModelComparison';
import PromptComparison from '@/components/evaluation/PromptComparison';
import QualityScorecard from '@/components/evaluation/QualityScorecard';
import EvaluationLeaderboard from '@/components/evaluation/EvaluationLeaderboard';
import { useEvaluation } from '@/hooks/useEvaluation';
import llmOpsService from '@/services/llmops';
import type { AIModel } from '@/types/llmops';

type TabKey = 'datasets' | 'runner' | 'models' | 'prompts' | 'scorecard' | 'leaderboard';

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
  value: string;
  sub: string;
  icon: typeof AssessmentIcon;
  tone: 'primary' | 'success' | 'warning' | 'secondary' | 'error';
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
        <Skeleton variant="text" width={70} height={40} sx={{ mt: 0.5 }} />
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

function EvaluationContent() {
  const [tab, setTab] = React.useState<TabKey>('datasets');
  const [models, setModels] = React.useState<AIModel[]>([]);

  const {
    dashboard,
    datasets,
    runs,
    benchmarks,
    scorecards,
    leaderboard,
    reports,
    loading,
    refreshing,
    executing,
    error,
    refresh,
    createDataset,
    updateDataset,
    deleteDataset,
    executeEvaluation,
    cancelRun,
  } = useEvaluation();

  React.useEffect(() => {
    void llmOpsService.models().then(setModels).catch(() => setModels([]));
  }, []);

  if (error && !loading && !dashboard) {
    return (
      <AppShell>
        <ErrorState description={error} onRetry={() => void refresh()} />
      </AppShell>
    );
  }

  const cards: {
    label: string;
    value: string;
    sub: string;
    icon: typeof AssessmentIcon;
    tone: 'primary' | 'success' | 'warning' | 'secondary' | 'error';
    to: TabKey;
  }[] = [
    {
      label: 'Active Runs',
      value: String(dashboard?.activeRuns ?? 0),
      sub: `${runs.length} total`,
      icon: PlayCircleIcon,
      tone: 'primary',
      to: 'runner',
    },
    {
      label: 'Datasets',
      value: String(dashboard?.datasets ?? 0),
      sub: `${datasets.reduce((t, d) => t + d.totalCases, 0)} test cases`,
      icon: DatasetIcon,
      tone: 'success',
      to: 'datasets',
    },
    {
      label: 'Experiments',
      value: String(dashboard?.experiments ?? 0),
      sub: 'auto-tracked from runs',
      icon: AssessmentIcon,
      tone: 'secondary',
      to: 'leaderboard',
    },
    {
      label: 'Average Score',
      value: `${(dashboard?.averageScore ?? 0).toFixed(1)}%`,
      sub: 'across all scorecards',
      icon: TrendingUpIcon,
      tone: 'secondary',
      to: 'scorecard',
    },
    {
      label: 'Regression Alerts',
      value: String(dashboard?.regressionAlerts ?? 0),
      sub: 'safety concerns flagged',
      icon: WarningAmberIcon,
      tone: 'error',
      to: 'scorecard',
    },
    {
      label: 'Benchmark Coverage',
      value: `${(dashboard?.benchmarkCoverage ?? 0).toFixed(0)}%`,
      sub: `${benchmarks.length} suites catalogued`,
      icon: EmojiEventsIcon,
      tone: 'warning',
      to: 'leaderboard',
    },
  ];

  return (
    <AppShell>
      <Stack spacing={4}>
        <PageHeader
          title="AI Evaluation & Benchmarking"
          subtitle="Evaluate, benchmark and continuously improve enterprise AI systems"
          actions={
            <Button
              variant="outlined"
              startIcon={<RefreshIcon />}
              disabled={loading || refreshing}
              onClick={() => void refresh()}
            >
              {refreshing ? 'Refreshing…' : 'Refresh'}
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
                <Grid key={card.label} size={{ xs: 6, sm: 4, md: 2 }}>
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
                <Tab value="datasets" icon={<DatasetIcon />} iconPosition="start" label="Dataset Manager" />
                <Tab value="runner" icon={<PlayCircleIcon />} iconPosition="start" label="Evaluation Runner" />
                <Tab value="models" icon={<TrendingUpIcon />} iconPosition="start" label="Model Comparison" />
                <Tab value="prompts" icon={<AssessmentIcon />} iconPosition="start" label="Prompt Comparison" />
                <Tab value="scorecard" icon={<WarningAmberIcon />} iconPosition="start" label="Quality Scorecard" />
                <Tab value="leaderboard" icon={<EmojiEventsIcon />} iconPosition="start" label="Leaderboard" />
              </Tabs>
              <Divider />

              <Box sx={{ p: { xs: 1.5, md: 2.5 } }}>
                {tab === 'datasets' && (
                  <EvaluationDatasetManager
                    datasets={datasets}
                    onCreate={createDataset}
                    onUpdate={updateDataset}
                    onDelete={deleteDataset}
                  />
                )}

                {tab === 'runner' && (
                  <EvaluationRunner
                    runs={runs}
                    datasets={datasets}
                    benchmarks={benchmarks}
                    executing={executing}
                    onExecute={executeEvaluation}
                    onCancel={cancelRun}
                  />
                )}

                {tab === 'models' && (
                  <ModelComparison runs={runs} scorecards={scorecards} models={models} />
                )}

                {tab === 'prompts' && <PromptComparison runs={runs} scorecards={scorecards} />}

                {tab === 'scorecard' && (
                  <QualityScorecard scorecards={scorecards} reports={reports} runs={runs} />
                )}

                {tab === 'leaderboard' && <EvaluationLeaderboard entries={leaderboard} />}
              </Box>
            </Card>
          </>
        )}
      </Stack>
    </AppShell>
  );
}

export default function EvaluationPage() {
  return <EvaluationContent />;
}
