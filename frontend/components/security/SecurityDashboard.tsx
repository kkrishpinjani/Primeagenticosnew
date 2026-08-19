'use client';

import * as React from 'react';
import BlockIcon from '@mui/icons-material/Block';
import GppGoodIcon from '@mui/icons-material/GppGood';
import GppMaybeIcon from '@mui/icons-material/GppMaybe';
import HubIcon from '@mui/icons-material/Hub';
import PolicyIcon from '@mui/icons-material/Policy';
import ReportProblemIcon from '@mui/icons-material/ReportProblem';
import ShieldIcon from '@mui/icons-material/Shield';
import WarningAmberIcon from '@mui/icons-material/WarningAmber';
import { Box, Card, CardContent, Chip, Divider, Grid, LinearProgress, Paper, Stack, Typography } from '@mui/material';

import AreaTrend from '@/components/charts/AreaTrend';
import { EmptyState } from '@/components/common/StateViews';
import type { SecurityDashboard as SecurityDashboardData } from '@/types/security';

interface SecurityDashboardProps {
  dashboard: SecurityDashboardData | null;
}

function scoreTone(score: number): 'success' | 'warning' | 'error' {
  if (score >= 80) return 'success';
  if (score >= 50) return 'warning';
  return 'error';
}

function KpiCard({
  label,
  value,
  icon: Icon,
  tone,
}: {
  label: string;
  value: string | number;
  icon: typeof ShieldIcon;
  tone: 'primary' | 'success' | 'warning' | 'error' | 'secondary';
}) {
  return (
    <Paper
      sx={(t) => ({
        p: 2.5,
        height: '100%',
        border: 1,
        borderColor: t.vars.palette.divider,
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
      <Typography variant="h4" sx={{ fontWeight: 750, mt: 0.5, letterSpacing: '-0.02em' }}>
        {value}
      </Typography>
    </Paper>
  );
}

export default function SecurityDashboard({ dashboard }: SecurityDashboardProps) {
  if (!dashboard) {
    return <EmptyState title="No security data yet" description="The AI security posture will appear once real telemetry is available." dense />;
  }

  const tone = scoreTone(dashboard.securityScore);
  const trendData = dashboard.postureTrend.map((p) => ({ date: p.date, value: p.score }));

  return (
    <Stack spacing={3}>
      <Grid container spacing={3}>
        <Grid size={{ xs: 12, md: 4 }}>
          <Card sx={{ height: '100%' }}>
            <CardContent>
              <Stack spacing={2} alignItems="center" textAlign="center" sx={{ py: 1 }}>
                <ShieldIcon color={tone} sx={{ fontSize: 40 }} />
                <Typography variant="h2" sx={{ fontWeight: 800 }} color={`${tone}.main`}>
                  {dashboard.securityScore}
                </Typography>
                <Typography variant="body2" color="text.secondary">
                  Overall AI Security Score
                </Typography>
                <LinearProgress
                  variant="determinate"
                  value={dashboard.securityScore}
                  color={tone}
                  sx={{ width: '100%', height: 8, borderRadius: 4 }}
                />
                <Chip
                  size="small"
                  icon={tone === 'success' ? <GppGoodIcon /> : <GppMaybeIcon />}
                  color={tone}
                  label={tone === 'success' ? 'Healthy posture' : tone === 'warning' ? 'Needs attention' : 'At risk'}
                />
              </Stack>
            </CardContent>
          </Card>
        </Grid>

        <Grid size={{ xs: 12, md: 8 }}>
          <Grid container spacing={2} sx={{ height: '100%' }}>
            <Grid size={{ xs: 6, md: 4 }}>
              <KpiCard label="Active Threats" value={dashboard.activeThreats} icon={ReportProblemIcon} tone="warning" />
            </Grid>
            <Grid size={{ xs: 6, md: 4 }}>
              <KpiCard label="Critical Alerts" value={dashboard.criticalAlerts} icon={WarningAmberIcon} tone="error" />
            </Grid>
            <Grid size={{ xs: 6, md: 4 }}>
              <KpiCard label="Blocked Attacks" value={dashboard.blockedAttacks} icon={BlockIcon} tone="secondary" />
            </Grid>
            <Grid size={{ xs: 6, md: 4 }}>
              <KpiCard label="Open Incidents" value={dashboard.openIncidents} icon={ReportProblemIcon} tone="error" />
            </Grid>
            <Grid size={{ xs: 6, md: 4 }}>
              <KpiCard label="Published Policies" value={dashboard.publishedPolicies} icon={PolicyIcon} tone="primary" />
            </Grid>
            <Grid size={{ xs: 6, md: 4 }}>
              <KpiCard label="MCP Servers Monitored" value={dashboard.mcpServersMonitored} icon={HubIcon} tone="secondary" />
            </Grid>
          </Grid>
        </Grid>
      </Grid>

      <Card>
        <CardContent>
          <Stack direction="row" justifyContent="space-between" alignItems="center" mb={1}>
            <Typography variant="h6">Security Posture Trend (7 days)</Typography>
            <Typography variant="caption" color="text.secondary">
              Derived from real daily guardrail &amp; security event volume
            </Typography>
          </Stack>
          <Divider sx={{ mb: 2 }} />
          {trendData.length === 0 ? (
            <EmptyState title="No trend data yet" dense />
          ) : (
            <AreaTrend data={trendData} seriesLabel="Posture score" valueSuffix="%" height={220} />
          )}
        </CardContent>
      </Card>

      <Card>
        <CardContent>
          <Typography variant="h6" gutterBottom>
            Model &amp; Provider Security Health
          </Typography>
          <Divider sx={{ mb: 2 }} />
          <Stack spacing={1}>
            <Stack direction="row" justifyContent="space-between">
              <Typography variant="body2" color="text.secondary">
                Deployments running without failure
              </Typography>
              <Typography variant="body2" fontWeight={700}>
                {dashboard.modelProviderHealthScore}%
              </Typography>
            </Stack>
            <LinearProgress
              variant="determinate"
              value={dashboard.modelProviderHealthScore}
              color={scoreTone(dashboard.modelProviderHealthScore)}
              sx={{ height: 8, borderRadius: 4 }}
            />
          </Stack>
        </CardContent>
      </Card>
    </Stack>
  );
}
