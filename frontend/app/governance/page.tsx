'use client';

/**
 * AI Governance, Risk & Compliance (GRC) Center (Sprint 12).
 *
 * Composition root only — `useGovernance` owns every fetch and mutation, and
 * each panel (policies, risks, approvals, compliance, evidence, reports) is a
 * self-contained component. Tabbed rather than one long scroll, same decision
 * LLMOps and Prompt Studio made. Each summary card doubles as a shortcut into
 * its tab.
 */

import * as React from 'react';
import { Alert, Box, Button, Card, CircularProgress, Divider, Grid, Skeleton, Stack, Tab, Tabs, Typography } from '@mui/material';
import AssignmentTurnedInIcon from '@mui/icons-material/AssignmentTurnedIn';
import AssessmentIcon from '@mui/icons-material/Assessment';
import FactCheckIcon from '@mui/icons-material/FactCheck';
import GavelIcon from '@mui/icons-material/Gavel';
import PolicyIcon from '@mui/icons-material/Policy';
import RefreshIcon from '@mui/icons-material/Refresh';
import WarningAmberIcon from '@mui/icons-material/WarningAmber';

import PageHeader from '@/components/common/PageHeader';
import { ErrorState } from '@/components/common/StateViews';
import AppShell from '@/components/layout/AppShell';
import AuditEvidenceRepository from '@/components/governance/AuditEvidenceRepository';
import ComplianceDashboard from '@/components/governance/ComplianceDashboard';
import GovernanceReports from '@/components/governance/GovernanceReports';
import ModelApprovalWorkflow from '@/components/governance/ModelApprovalWorkflow';
import PolicyManager from '@/components/governance/PolicyManager';
import RiskRegister from '@/components/governance/RiskRegister';
import { useGovernance } from '@/hooks/useGovernance';

type TabKey = 'policies' | 'risks' | 'approvals' | 'compliance' | 'evidence' | 'reports';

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
  icon: typeof PolicyIcon;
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

function GovernanceContent() {
  const [tab, setTab] = React.useState<TabKey>('policies');

  const {
    dashboard,
    policies,
    risks,
    frameworks,
    controls,
    approvals,
    evidence,
    assets,
    modelCards,
    reports,
    loading,
    refreshing,
    error,
    refresh,
    createPolicy,
    updatePolicy,
    deletePolicy,
    createRisk,
    updateRisk,
    deleteRisk,
    approveModel,
    rejectModel,
    generateReport,
  } = useGovernance();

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
    icon: typeof PolicyIcon;
    tone: 'primary' | 'success' | 'warning' | 'secondary' | 'error';
    to: TabKey;
  }[] = [
    { label: 'Active Policies', value: dashboard?.activePolicies ?? 0, sub: `${policies.length} total`, icon: PolicyIcon, tone: 'primary', to: 'policies' },
    { label: 'Open Risks', value: dashboard?.openRisks ?? 0, sub: `${risks.length} total`, icon: WarningAmberIcon, tone: 'error', to: 'risks' },
    { label: 'Pending Approvals', value: dashboard?.pendingApprovals ?? 0, sub: `${approvals.length} total`, icon: AssignmentTurnedInIcon, tone: 'warning', to: 'approvals' },
    { label: 'Compliance', value: `${dashboard?.complianceScore ?? 0}%`, sub: `${controls.length} controls`, icon: FactCheckIcon, tone: 'success', to: 'compliance' },
    { label: 'Audit Evidence', value: dashboard?.auditEvidence ?? 0, sub: `${assets.length} governed assets`, icon: GavelIcon, tone: 'secondary', to: 'evidence' },
  ];

  return (
    <AppShell>
      <Stack spacing={4}>
        <PageHeader
          title="AI Governance & Compliance"
          subtitle="Govern policies, risks, approvals and regulatory compliance"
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
                <Tab value="policies" icon={<PolicyIcon />} iconPosition="start" label="Policy Manager" />
                <Tab value="risks" icon={<WarningAmberIcon />} iconPosition="start" label="Risk Register" />
                <Tab value="approvals" icon={<AssignmentTurnedInIcon />} iconPosition="start" label="Approvals" />
                <Tab value="compliance" icon={<FactCheckIcon />} iconPosition="start" label="Compliance" />
                <Tab value="evidence" icon={<GavelIcon />} iconPosition="start" label="Audit Evidence" />
                <Tab value="reports" icon={<AssessmentIcon />} iconPosition="start" label="Reports" />
              </Tabs>
              <Divider />

              <Box sx={{ p: { xs: 1.5, md: 2.5 } }}>
                {tab === 'policies' && (
                  <PolicyManager policies={policies} onCreate={createPolicy} onUpdate={updatePolicy} onDelete={deletePolicy} />
                )}

                {tab === 'risks' && (
                  <RiskRegister risks={risks} onCreate={createRisk} onUpdate={updateRisk} onDelete={deleteRisk} />
                )}

                {tab === 'approvals' && (
                  <ModelApprovalWorkflow
                    approvals={approvals}
                    modelCards={modelCards}
                    onApprove={approveModel}
                    onReject={rejectModel}
                  />
                )}

                {tab === 'compliance' && <ComplianceDashboard frameworks={frameworks} controls={controls} />}

                {tab === 'evidence' && <AuditEvidenceRepository evidence={evidence} assets={assets} />}

                {tab === 'reports' && <GovernanceReports reports={reports} onGenerate={generateReport} />}
              </Box>
            </Card>
          </>
        )}
      </Stack>
    </AppShell>
  );
}

export default function GovernancePage() {
  return <GovernanceContent />;
}
