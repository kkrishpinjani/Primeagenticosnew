'use client';

/**
 * DSPy — native feature (Sprint 23).
 *
 * The fourth engine pillar's governance/monitoring surface: overview,
 * programs (with their real architecture graph and a live test console),
 * datasets, evaluations, optimizations, traces, insights, logs and
 * configuration. Composition root only — `useDspy` owns every fetch/
 * mutation, each panel is a self-contained component, same tabbed decision
 * every prior pillar dashboard made (`app/crewai/page.tsx`).
 *
 * Deep authoring lives in the DSPy Console (`/dspy/console`) — like CrewAI,
 * DSPy ships no self-hostable web product to link to, so the Console is a
 * first-party workspace over this same real data, not an external redirect.
 */

import * as React from 'react';
import { Alert, Box, Button, Card, Chip, CircularProgress, Divider, Grid, Stack, Tab, Tabs, Typography } from '@mui/material';
import ArticleIcon from '@mui/icons-material/Article';
import DashboardIcon from '@mui/icons-material/Dashboard';
import DatasetIcon from '@mui/icons-material/Dataset';
import EmojiEventsIcon from '@mui/icons-material/EmojiEvents';
import HistoryIcon from '@mui/icons-material/History';
import InsightsIcon from '@mui/icons-material/Insights';
import OpenInNewIcon from '@mui/icons-material/OpenInNew';
import PsychologyAltIcon from '@mui/icons-material/PsychologyAlt';
import RefreshIcon from '@mui/icons-material/Refresh';
import SettingsIcon from '@mui/icons-material/Settings';
import TuneIcon from '@mui/icons-material/Tune';
import Link from 'next/link';

import PageHeader from '@/components/common/PageHeader';
import { ErrorState } from '@/components/common/StateViews';
import AppShell from '@/components/layout/AppShell';
import DspyConfiguration from '@/components/dspy/DspyConfiguration';
import DspyDatasets from '@/components/dspy/DspyDatasets';
import DspyEvaluation from '@/components/dspy/DspyEvaluation';
import DspyExecutionConsole from '@/components/dspy/DspyExecutionConsole';
import DspyInsights from '@/components/dspy/DspyInsights';
import DspyLogs from '@/components/dspy/DspyLogs';
import DspyOptimization from '@/components/dspy/DspyOptimization';
import DspyOverview from '@/components/dspy/DspyOverview';
import DspyProgramGraph from '@/components/dspy/DspyProgramGraph';
import DspyPrograms from '@/components/dspy/DspyPrograms';
import DspyTraces from '@/components/dspy/DspyTraces';
import { useDspy } from '@/hooks/useDspy';

type TabKey = 'overview' | 'programs' | 'datasets' | 'evaluations' | 'optimizations' | 'traces' | 'insights' | 'logs' | 'configuration';

export default function DspyPage() {
  const [tab, setTab] = React.useState<TabKey>('overview');
  const dspy = useDspy();

  if (dspy.error && !dspy.loading && !dspy.dashboard) {
    return (
      <AppShell>
        <ErrorState description={dspy.error} onRetry={() => void dspy.refresh()} />
      </AppShell>
    );
  }

  const cards: Array<{ label: string; value: string | number; sub: string; icon: typeof PsychologyAltIcon; tone: 'primary' | 'success' | 'warning' | 'secondary'; to: TabKey }> = [
    { label: 'Programs', value: dspy.dashboard?.totalPrograms ?? 0, sub: `${dspy.dashboard?.totalDatasets ?? 0} datasets`, icon: PsychologyAltIcon, tone: 'primary', to: 'programs' },
    { label: 'Executions', value: (dspy.dashboard?.totalExecutions ?? 0).toLocaleString(), sub: `${(dspy.dashboard?.successRate ?? 0).toFixed(1)}% success`, icon: HistoryIcon, tone: 'success', to: 'traces' },
    { label: 'Optimization runs', value: dspy.dashboard?.totalOptimizationRuns ?? 0, sub: 'Real teleprompter compiles', icon: TuneIcon, tone: 'secondary', to: 'optimizations' },
    { label: 'DSPy engine', value: dspy.dashboard?.engine.available ? 'Available' : 'Unavailable', sub: dspy.dashboard?.engine.version ? `v${dspy.dashboard.engine.version}` : 'Sidecar status', icon: SettingsIcon, tone: dspy.dashboard?.engine.available ? 'success' : 'warning', to: 'configuration' },
  ];

  return (
    <AppShell>
      <Stack spacing={4}>
        <PageHeader
          title="DSPy"
          subtitle="Programmatic LM pipelines — real signatures, real modules, real optimizers, compiled against the real DSPy runtime."
          actions={
            <>
              <Chip icon={<PsychologyAltIcon />} label="Real Runtime" color="primary" variant="outlined" />
              <Button component={Link} href="/dspy/console" variant="contained" startIcon={<OpenInNewIcon />}>
                Open DSPy Console
              </Button>
              <Button startIcon={<RefreshIcon />} disabled={dspy.loading || dspy.refreshing} onClick={() => void dspy.refresh()}>
                Refresh
              </Button>
            </>
          }
        />

        {dspy.error && <Alert severity="error">{dspy.error}</Alert>}

        {dspy.loading ? (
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
                <Tab value="overview" icon={<DashboardIcon />} iconPosition="start" label="Overview" />
                <Tab value="programs" icon={<PsychologyAltIcon />} iconPosition="start" label="Programs" />
                <Tab value="datasets" icon={<DatasetIcon />} iconPosition="start" label="Datasets" />
                <Tab value="evaluations" icon={<EmojiEventsIcon />} iconPosition="start" label="Evaluations" />
                <Tab value="optimizations" icon={<TuneIcon />} iconPosition="start" label="Optimizations" />
                <Tab value="traces" icon={<HistoryIcon />} iconPosition="start" label="Traces" />
                <Tab value="insights" icon={<InsightsIcon />} iconPosition="start" label="Insights" />
                <Tab value="logs" icon={<ArticleIcon />} iconPosition="start" label="Logs" />
                <Tab value="configuration" icon={<SettingsIcon />} iconPosition="start" label="Configuration" />
              </Tabs>
              <Divider />

              <Box sx={{ p: { xs: 1.5, md: 2.5 } }}>
                {tab === 'overview' && <DspyOverview dashboard={dspy.dashboard} loading={dspy.loading} />}
                {tab === 'programs' && (
                  <Stack spacing={2.5}>
                    <DspyPrograms dspy={dspy} />
                    {dspy.selectedProgram && (
                      <>
                        <Divider />
                        <Typography variant="subtitle2" sx={{ fontWeight: 700 }}>
                          Architecture — {dspy.selectedProgram.name}
                        </Typography>
                        <DspyProgramGraph program={dspy.selectedProgram} />
                        <DspyExecutionConsole dspy={dspy} />
                      </>
                    )}
                  </Stack>
                )}
                {tab === 'datasets' && <DspyDatasets dspy={dspy} />}
                {tab === 'evaluations' && <DspyEvaluation dspy={dspy} />}
                {tab === 'optimizations' && <DspyOptimization dspy={dspy} />}
                {tab === 'traces' && <DspyTraces dspy={dspy} />}
                {tab === 'insights' && <DspyInsights dspy={dspy} />}
                {tab === 'logs' && <DspyLogs dspy={dspy} />}
                {tab === 'configuration' && <DspyConfiguration dspy={dspy} />}
              </Box>
            </Card>
          </>
        )}

        <Divider />
        <Stack direction={{ xs: 'column', sm: 'row' }} justifyContent="space-between" spacing={1}>
          <Typography variant="caption" sx={{ color: 'text.secondary' }}>
            DSPy runs as a real programmatic LM runtime — the Stanford DSPy library, in an isolated sidecar process — connected to this platform&apos;s identity, execution ledger and observability layers.
          </Typography>
          <Stack direction="row" spacing={1}>
            <Chip size="small" icon={<PsychologyAltIcon />} label="Runtime Connected" color="success" variant="outlined" />
            <Chip size="small" icon={<SettingsIcon />} label="Platform Governed" variant="outlined" />
          </Stack>
        </Stack>
      </Stack>
    </AppShell>
  );
}
