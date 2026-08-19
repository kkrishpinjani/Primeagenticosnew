'use client';

/**
 * AI FinOps & Cost Intelligence Center (Sprint 13).
 *
 * Composition root only — `useFinOps` owns every fetch and mutation, and
 * each panel (cost dashboard, token analytics, model cost explorer,
 * optimization advisor, budget management, reports) is a self-contained
 * component. Tabbed rather than one long scroll, same decision every prior
 * sprint's dashboard made. Each summary card doubles as a shortcut into its
 * tab.
 */

import * as React from 'react';
import { Alert, Box, Button, Card, CircularProgress, Divider, Grid, Skeleton, Stack, Tab, Tabs, Typography } from '@mui/material';
import AccountBalanceWalletIcon from '@mui/icons-material/AccountBalanceWallet';
import AssessmentIcon from '@mui/icons-material/Assessment';
import AttachMoneyIcon from '@mui/icons-material/AttachMoney';
import AutoAwesomeIcon from '@mui/icons-material/AutoAwesome';
import RefreshIcon from '@mui/icons-material/Refresh';
import SmartToyIcon from '@mui/icons-material/SmartToy';
import TokenIcon from '@mui/icons-material/Token';

import PageHeader from '@/components/common/PageHeader';
import { ErrorState } from '@/components/common/StateViews';
import AppShell from '@/components/layout/AppShell';
import BudgetManagement from '@/components/finops/BudgetManagement';
import CostDashboard from '@/components/finops/CostDashboard';
import CostOptimizationAdvisor from '@/components/finops/CostOptimizationAdvisor';
import FinOpsReports from '@/components/finops/FinOpsReports';
import ModelCostExplorer from '@/components/finops/ModelCostExplorer';
import TokenAnalytics from '@/components/finops/TokenAnalytics';
import { useFinOps } from '@/hooks/useFinOps';

type TabKey = 'cost' | 'tokens' | 'models' | 'optimization' | 'budgets' | 'reports';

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
  icon: typeof AttachMoneyIcon;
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

function FinOpsContent() {
  const [tab, setTab] = React.useState<TabKey>('cost');

  const {
    dashboard,
    summary,
    tokenUsage,
    modelCosts,
    agentCosts,
    infrastructure,
    budgets,
    chargebacks,
    recommendations,
    forecasts,
    reports,
    loading,
    refreshing,
    error,
    refresh,
    createBudget,
    updateBudget,
    deleteBudget,
    generateReport,
  } = useFinOps();

  if (error && !loading && !dashboard) {
    return (
      <AppShell>
        <ErrorState description={error} onRetry={() => void refresh()} />
      </AppShell>
    );
  }

  const cards: {
    label: string;
    value: string | number;
    sub: string;
    icon: typeof AttachMoneyIcon;
    tone: 'primary' | 'success' | 'warning' | 'secondary';
    to: TabKey;
  }[] = [
    { label: 'Monthly Spend', value: `$${dashboard?.monthlySpend ?? 0}`, sub: `$${dashboard?.projectedSpend ?? 0} projected`, icon: AttachMoneyIcon, tone: 'success', to: 'cost' },
    { label: 'Token Usage', value: (dashboard?.tokenUsage ?? 0).toLocaleString(), sub: `${dashboard?.requests ?? 0} requests`, icon: TokenIcon, tone: 'primary', to: 'tokens' },
    { label: 'Models Tracked', value: modelCosts.length, sub: `${agentCosts.length} agents`, icon: SmartToyIcon, tone: 'secondary', to: 'models' },
    { label: 'Savings Found', value: `$${recommendations.reduce((t, r) => t + r.estimatedMonthlySavings, 0).toFixed(0)}`, sub: `${dashboard?.optimizationOpportunities ?? 0} opportunities`, icon: AutoAwesomeIcon, tone: 'warning', to: 'optimization' },
    { label: 'Budgets', value: dashboard?.activeBudgets ?? 0, sub: `${budgets.filter((b) => b.status !== 'Healthy').length} need attention`, icon: AccountBalanceWalletIcon, tone: 'primary', to: 'budgets' },
  ];

  return (
    <AppShell>
      <Stack spacing={4}>
        <PageHeader
          title="AI FinOps & Cost Intelligence"
          subtitle="Monitor AI spending, optimize costs, and manage enterprise AI budgets"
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
              <Tabs value={tab} onChange={(_, value) => setTab(value)} variant="scrollable" scrollButtons="auto" sx={{ px: 1 }}>
                <Tab value="cost" icon={<AttachMoneyIcon />} iconPosition="start" label="Cost Dashboard" />
                <Tab value="tokens" icon={<TokenIcon />} iconPosition="start" label="Token Analytics" />
                <Tab value="models" icon={<SmartToyIcon />} iconPosition="start" label="Model Cost Explorer" />
                <Tab value="optimization" icon={<AutoAwesomeIcon />} iconPosition="start" label="Optimization" />
                <Tab value="budgets" icon={<AccountBalanceWalletIcon />} iconPosition="start" label="Budgets" />
                <Tab value="reports" icon={<AssessmentIcon />} iconPosition="start" label="Reports" />
              </Tabs>
              <Divider />

              <Box sx={{ p: { xs: 1.5, md: 2.5 } }}>
                {tab === 'cost' && <CostDashboard dashboard={dashboard} summary={summary} />}

                {tab === 'tokens' && <TokenAnalytics usage={tokenUsage} />}

                {tab === 'models' && (
                  <ModelCostExplorer modelCosts={modelCosts} agentCosts={agentCosts} infrastructure={infrastructure} />
                )}

                {tab === 'optimization' && (
                  <CostOptimizationAdvisor recommendations={recommendations} forecasts={forecasts} />
                )}

                {tab === 'budgets' && (
                  <BudgetManagement
                    budgets={budgets}
                    chargebacks={chargebacks}
                    onCreate={createBudget}
                    onUpdate={updateBudget}
                    onDelete={deleteBudget}
                  />
                )}

                {tab === 'reports' && <FinOpsReports reports={reports} onGenerate={generateReport} />}
              </Box>
            </Card>
          </>
        )}
      </Stack>
    </AppShell>
  );
}

export default function FinOpsPage() {
  return <FinOpsContent />;
}
