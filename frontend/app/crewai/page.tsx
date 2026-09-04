'use client';

/**
 * CrewAI — native feature (Sprint 22).
 *
 * The governance/monitoring surface for the multi-agent pillar: overview,
 * read views over agents/crews/tasks/tools, execution history, logs,
 * insights and configuration. Composition root only — `useCrewAi` owns every
 * fetch/mutation, each panel is a self-contained component, same tabbed
 * decision every prior pillar dashboard made (`app/dify/page.tsx`).
 *
 * Deep authoring (creating/editing agents, crews, tasks, running with the
 * full topology graph) lives in the CrewAI Console (`/crewai/console`) — the
 * "Open CrewAI Console" action below is this pillar's equivalent of Dify/n8n's
 * external Console link, except real and internal: CrewAI ships no
 * self-hostable web product to link to, so the Console is a first-party
 * workspace over this same real data, not a disconnected copy.
 */

import * as React from 'react';
import { Alert, Box, Button, Card, Chip, CircularProgress, Divider, Grid, Stack, Tab, Tabs, Typography } from '@mui/material';
import AssignmentIcon from '@mui/icons-material/Assignment';
import BuildIcon from '@mui/icons-material/Build';
import DashboardIcon from '@mui/icons-material/Dashboard';
import GroupsIcon from '@mui/icons-material/Groups';
import HistoryIcon from '@mui/icons-material/History';
import HubIcon from '@mui/icons-material/Hub';
import InsightsIcon from '@mui/icons-material/Insights';
import ArticleIcon from '@mui/icons-material/Article';
import OpenInNewIcon from '@mui/icons-material/OpenInNew';
import RefreshIcon from '@mui/icons-material/Refresh';
import SettingsIcon from '@mui/icons-material/Settings';
import SmartToyIcon from '@mui/icons-material/SmartToy';
import Link from 'next/link';

import PageHeader from '@/components/common/PageHeader';
import { ErrorState } from '@/components/common/StateViews';
import AppShell from '@/components/layout/AppShell';
import CrewAiConfiguration from '@/components/crewai/CrewAiConfiguration';
import CrewAiExecutionHistory from '@/components/crewai/CrewAiExecutionHistory';
import CrewAiInsights from '@/components/crewai/CrewAiInsights';
import CrewAiLogs from '@/components/crewai/CrewAiLogs';
import CrewAiOverview from '@/components/crewai/CrewAiOverview';
import CrewAiRoster from '@/components/crewai/CrewAiRoster';
import CrewAiCrews from '@/components/crewai/CrewAiCrews';
import CrewAiTasks from '@/components/crewai/CrewAiTasks';
import CrewAiTools from '@/components/crewai/CrewAiTools';
import { useCrewAi } from '@/hooks/useCrewAi';

type TabKey = 'overview' | 'agents' | 'crews' | 'tasks' | 'tools' | 'executions' | 'logs' | 'insights' | 'configuration';

export default function CrewAiPage() {
  const [tab, setTab] = React.useState<TabKey>('overview');
  const crewAi = useCrewAi();

  if (crewAi.error && !crewAi.loading && !crewAi.dashboard) {
    return (
      <AppShell>
        <ErrorState description={crewAi.error} onRetry={() => void crewAi.refresh()} />
      </AppShell>
    );
  }

  const cards: Array<{ label: string; value: string | number; sub: string; icon: typeof GroupsIcon; tone: 'primary' | 'success' | 'warning' | 'secondary'; to: TabKey }> = [
    { label: 'Crews', value: crewAi.dashboard?.totalCrews ?? 0, sub: `${crewAi.dashboard?.totalAgents ?? 0} agents involved`, icon: GroupsIcon, tone: 'primary', to: 'crews' },
    { label: 'Executions', value: (crewAi.dashboard?.totalExecutions ?? 0).toLocaleString(), sub: `${(crewAi.dashboard?.successRate ?? 0).toFixed(1)}% success`, icon: HistoryIcon, tone: 'success', to: 'executions' },
    { label: 'Task templates', value: crewAi.dashboard?.totalTasks ?? 0, sub: 'Configured per crew', icon: AssignmentIcon, tone: 'secondary', to: 'tasks' },
    { label: 'CrewAI engine', value: crewAi.dashboard?.engine.available ? 'Available' : 'Unavailable', sub: crewAi.dashboard?.engine.version ? `v${crewAi.dashboard.engine.version}` : 'Sidecar status', icon: SettingsIcon, tone: crewAi.dashboard?.engine.available ? 'success' : 'warning', to: 'configuration' },
  ];

  return (
    <AppShell>
      <Stack spacing={4}>
        <PageHeader
          title="CrewAI"
          subtitle="Multi-agent orchestration — real crews, real agents, real CrewAI runtime, governed by this platform."
          actions={
            <>
              <Chip icon={<HubIcon />} label="Real Runtime" color="primary" variant="outlined" />
              <Button component={Link} href="/crewai/console" variant="contained" startIcon={<OpenInNewIcon />}>
                Open CrewAI Console
              </Button>
              <Button startIcon={<RefreshIcon />} disabled={crewAi.loading || crewAi.refreshing} onClick={() => void crewAi.refresh()}>
                Refresh
              </Button>
            </>
          }
        />

        {crewAi.error && <Alert severity="error">{crewAi.error}</Alert>}

        {crewAi.loading ? (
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
                <Tab value="agents" icon={<SmartToyIcon />} iconPosition="start" label="Agents" />
                <Tab value="crews" icon={<GroupsIcon />} iconPosition="start" label="Crews" />
                <Tab value="tasks" icon={<AssignmentIcon />} iconPosition="start" label="Tasks" />
                <Tab value="tools" icon={<BuildIcon />} iconPosition="start" label="Tools" />
                <Tab value="executions" icon={<HistoryIcon />} iconPosition="start" label="Executions" />
                <Tab value="logs" icon={<ArticleIcon />} iconPosition="start" label="Logs" />
                <Tab value="insights" icon={<InsightsIcon />} iconPosition="start" label="Insights" />
                <Tab value="configuration" icon={<SettingsIcon />} iconPosition="start" label="Configuration" />
              </Tabs>
              <Divider />

              <Box sx={{ p: { xs: 1.5, md: 2.5 } }}>
                {tab === 'overview' && <CrewAiOverview dashboard={crewAi.dashboard} loading={crewAi.loading} />}
                {tab === 'agents' && <CrewAiRoster crewAi={crewAi} />}
                {tab === 'crews' && <CrewAiCrews crewAi={crewAi} />}
                {tab === 'tasks' && <CrewAiTasks crewAi={crewAi} />}
                {tab === 'tools' && <CrewAiTools crewAi={crewAi} />}
                {tab === 'executions' && <CrewAiExecutionHistory crewAi={crewAi} />}
                {tab === 'logs' && <CrewAiLogs crewAi={crewAi} />}
                {tab === 'insights' && <CrewAiInsights crewAi={crewAi} />}
                {tab === 'configuration' && <CrewAiConfiguration crewAi={crewAi} />}
              </Box>
            </Card>
          </>
        )}

        <Divider />
        <Stack direction={{ xs: 'column', sm: 'row' }} justifyContent="space-between" spacing={1}>
          <Typography variant="caption" sx={{ color: 'text.secondary' }}>
            CrewAI runs as a real multi-agent orchestration runtime — native orchestrator plus an isolated CrewAI sidecar process — connected to this platform&apos;s identity, execution ledger and observability layers.
          </Typography>
          <Stack direction="row" spacing={1}>
            <Chip size="small" icon={<HubIcon />} label="Runtime Connected" color="success" variant="outlined" />
            <Chip size="small" icon={<SettingsIcon />} label="Platform Governed" variant="outlined" />
          </Stack>
        </Stack>
      </Stack>
    </AppShell>
  );
}
