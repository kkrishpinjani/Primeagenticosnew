'use client';

/**
 * AI Observability & Reliability Center (Sprint 10).
 *
 * Composition root only — `useObservability` owns every fetch and mutation.
 * Tabbed for the same reason the LLMOps Center and Integration Hub are: six
 * panels stacked vertically means scrolling past five of them to reach the
 * one you want. Each summary card doubles as a shortcut into its tab.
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
import AccountTreeIcon from '@mui/icons-material/AccountTree';
import AttachMoneyIcon from '@mui/icons-material/AttachMoney';
import HistoryIcon from '@mui/icons-material/History';
import RefreshIcon from '@mui/icons-material/Refresh';
import ShieldIcon from '@mui/icons-material/Shield';
import SpeedIcon from '@mui/icons-material/Speed';
import TimelineIcon from '@mui/icons-material/Timeline';
import TroubleshootIcon from '@mui/icons-material/Troubleshoot';
import WarningAmberIcon from '@mui/icons-material/WarningAmber';

import AppShell from '@/components/layout/AppShell';
import PageHeader from '@/components/common/PageHeader';
import { ErrorState } from '@/components/common/StateViews';
import AgentCallGraph from '@/components/observability/AgentCallGraph';
import CostAnalytics from '@/components/observability/CostAnalytics';
import ExecutionTimeline from '@/components/observability/ExecutionTimeline';
import SafetyGuardrails from '@/components/observability/SafetyGuardrails';
import SessionReplay from '@/components/observability/SessionReplay';
import TraceExplorer from '@/components/observability/TraceExplorer';
import { useObservability } from '@/hooks/useObservability';

type TabKey = 'traces' | 'timeline' | 'graph' | 'safety' | 'cost' | 'replay';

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
  icon: typeof TimelineIcon;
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

function ObservabilityContent() {
  const [tab, setTab] = React.useState<TabKey>('traces');

  const {
    dashboard,
    traces,
    sessions,
    costs,
    tokens,
    safetyEvents,
    guardrailViolations,
    alerts,
    auditRecords,
    spans,
    selectedTraceId,
    inspecting,
    timeline,
    loadingTimeline,
    activeReplay,
    replaying,
    loading,
    refreshing,
    error,
    refresh,
    loadTrace,
    loadTimeline,
    replaySession,
    acknowledgeAlert,
  } = useObservability();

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
    icon: typeof TimelineIcon;
    tone: 'primary' | 'success' | 'warning' | 'secondary' | 'error';
    to: TabKey;
  }[] = [
    {
      label: 'Active Traces',
      value: String(dashboard?.activeTraces ?? 0),
      sub: `${traces.length} loaded`,
      icon: TimelineIcon,
      tone: 'primary',
      to: 'traces',
    },
    {
      label: 'Avg Latency',
      value: `${dashboard?.averageLatencyMs ?? 0} ms`,
      sub: 'across traces and spans',
      icon: SpeedIcon,
      tone: 'secondary',
      to: 'timeline',
    },
    {
      label: 'Success Rate',
      value: `${dashboard?.successRate ?? 100}%`,
      sub: 'completed vs. failed',
      icon: TroubleshootIcon,
      tone: 'success',
      to: 'traces',
    },
    {
      label: "Today's AI Cost",
      value: `$${(dashboard?.totalCostToday ?? 0).toFixed(4)}`,
      sub: `${(dashboard?.totalTokensToday ?? 0).toLocaleString()} tokens today`,
      icon: AttachMoneyIcon,
      tone: 'warning',
      to: 'cost',
    },
    {
      label: 'Safety Events',
      value: String(dashboard?.safetyEventsToday ?? 0),
      sub: 'detected today',
      icon: ShieldIcon,
      tone: 'secondary',
      to: 'safety',
    },
    {
      label: 'Open Alerts',
      value: String(dashboard?.activeAlerts ?? 0),
      sub: 'need acknowledgement',
      icon: WarningAmberIcon,
      tone: 'error',
      to: 'safety',
    },
  ];

  return (
    <AppShell>
      <Stack spacing={4}>
        <PageHeader
          title="AI Observability & Reliability"
          subtitle="Trace, debug, secure and optimize production AI systems"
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
                <Tab value="traces" icon={<TimelineIcon />} iconPosition="start" label="Trace Explorer" />
                <Tab value="timeline" icon={<SpeedIcon />} iconPosition="start" label="Execution Timeline" />
                <Tab value="graph" icon={<AccountTreeIcon />} iconPosition="start" label="Agent Call Graph" />
                <Tab value="safety" icon={<ShieldIcon />} iconPosition="start" label="Safety & Guardrails" />
                <Tab value="cost" icon={<AttachMoneyIcon />} iconPosition="start" label="Cost Analytics" />
                <Tab value="replay" icon={<HistoryIcon />} iconPosition="start" label="Session Replay" />
              </Tabs>
              <Divider />

              <Box sx={{ p: { xs: 1.5, md: 2.5 } }}>
                {tab === 'traces' && (
                  <TraceExplorer
                    traces={traces}
                    spans={spans}
                    alerts={alerts}
                    selectedTraceId={selectedTraceId}
                    inspecting={inspecting}
                    loading={loading}
                    onLoadTrace={loadTrace}
                  />
                )}

                {tab === 'timeline' && (
                  <ExecutionTimeline
                    traces={traces}
                    timeline={timeline}
                    loading={loadingTimeline}
                    onLoadTimeline={loadTimeline}
                  />
                )}

                {tab === 'graph' && (
                  <AgentCallGraph
                    traces={traces}
                    spans={spans}
                    selectedTraceId={selectedTraceId}
                    loading={inspecting}
                    onSelectTrace={loadTrace}
                  />
                )}

                {tab === 'safety' && (
                  <SafetyGuardrails
                    safetyEvents={safetyEvents}
                    violations={guardrailViolations}
                    alerts={alerts}
                    loading={loading}
                    onAcknowledgeAlert={acknowledgeAlert}
                  />
                )}

                {tab === 'cost' && <CostAnalytics costs={costs} tokens={tokens} loading={loading} />}

                {tab === 'replay' && (
                  <SessionReplay
                    sessions={sessions}
                    auditRecords={auditRecords}
                    activeReplay={activeReplay}
                    replaying={replaying}
                    loading={loading}
                    onReplay={replaySession}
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

export default function ObservabilityPage() {
  return <ObservabilityContent />;
}
