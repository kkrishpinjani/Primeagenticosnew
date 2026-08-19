'use client';

import * as React from 'react';
import AttachMoneyIcon from '@mui/icons-material/AttachMoney';
import InsightsIcon from '@mui/icons-material/Insights';
import MemoryIcon from '@mui/icons-material/Memory';
import PaidIcon from '@mui/icons-material/Paid';
import RequestQuoteIcon from '@mui/icons-material/RequestQuote';
import TrendingUpIcon from '@mui/icons-material/TrendingUp';
import { Box, Card, CardContent, Chip, Divider, Grid, LinearProgress, Paper, Stack, Typography } from '@mui/material';

import type { CostSummary, FinOpsDashboard } from '@/types/finops';

interface CostDashboardProps {
  dashboard: FinOpsDashboard | null;
  summary: CostSummary | null;
}

function MetricCard({ title, value, icon }: { title: string; value: string | number; icon: React.ReactNode }) {
  return (
    <Paper sx={{ p: 3 }}>
      <Stack spacing={2}>
        {icon}
        <Typography variant="body2" color="text.secondary">
          {title}
        </Typography>
        <Typography variant="h4" fontWeight={700}>
          {value}
        </Typography>
      </Stack>
    </Paper>
  );
}

export default function CostDashboard({ dashboard, summary }: CostDashboardProps) {
  const monthlySpend = summary?.monthlyCost ?? dashboard?.monthlySpend ?? 0;
  const projectedSpend = summary?.projectedMonthlyCost ?? dashboard?.projectedSpend ?? 0;
  const infrastructureCost = dashboard?.infrastructureCost ?? 0;

  const spendProgress = projectedSpend === 0 ? 0 : Math.min(100, Math.round((monthlySpend / projectedSpend) * 100));

  const modelShare = monthlySpend + infrastructureCost === 0 ? 0 : Math.round((monthlySpend / (monthlySpend + infrastructureCost)) * 100);
  const infraShare = 100 - modelShare;

  return (
    <Stack spacing={3}>
      <Box display="flex" justifyContent="space-between" alignItems="center">
        <Typography variant="h6">Executive Cost Dashboard</Typography>
        <Chip icon={<AttachMoneyIcon />} label="AI Spend" color="primary" />
      </Box>

      <Paper sx={{ p: 4 }}>
        <Stack spacing={2}>
          <Typography>Monthly AI Spend (month-to-date)</Typography>
          <Typography variant="h2" fontWeight={700}>
            ${monthlySpend.toLocaleString()}
          </Typography>
          <Typography color="text.secondary">Projected Month-End: ${projectedSpend.toLocaleString()}</Typography>
          <LinearProgress variant="determinate" value={spendProgress} />
        </Stack>
      </Paper>

      <Grid container spacing={2}>
        <Grid size={{ xs: 12, md: 3 }}>
          <MetricCard title="Today's Spend" value={`$${summary?.todayCost ?? 0}`} icon={<PaidIcon color="success" />} />
        </Grid>
        <Grid size={{ xs: 12, md: 3 }}>
          <MetricCard
            title="Total Requests"
            value={summary?.totalRequests ?? dashboard?.requests ?? 0}
            icon={<RequestQuoteIcon color="primary" />}
          />
        </Grid>
        <Grid size={{ xs: 12, md: 3 }}>
          <MetricCard
            title="Average Cost / Request"
            value={`$${(summary?.averageCostPerRequest ?? 0).toFixed(4)}`}
            icon={<TrendingUpIcon color="warning" />}
          />
        </Grid>
        <Grid size={{ xs: 12, md: 3 }}>
          <MetricCard title="Infrastructure" value={`$${infrastructureCost}`} icon={<MemoryIcon color="secondary" />} />
        </Grid>
      </Grid>

      <Card>
        <CardContent>
          <Typography variant="h6">Spend Breakdown</Typography>
          <Divider sx={{ my: 2 }} />
          <Grid container spacing={2}>
            <Grid size={{ xs: 12, md: 6 }}>
              <Paper sx={{ p: 3 }}>
                <Typography variant="subtitle2">Model Inference ({modelShare}%)</Typography>
                <Typography variant="h4">${monthlySpend.toLocaleString()}</Typography>
              </Paper>
            </Grid>
            <Grid size={{ xs: 12, md: 6 }}>
              <Paper sx={{ p: 3 }}>
                <Typography variant="subtitle2">GPU / Infrastructure ({infraShare}%)</Typography>
                <Typography variant="h4">${infrastructureCost.toLocaleString()}</Typography>
              </Paper>
            </Grid>
          </Grid>
          <Typography variant="caption" color="text.secondary" sx={{ mt: 2, display: 'block' }}>
            Local GPU inventory has no metered cloud bill, so infrastructure cost is genuinely $0 on this
            deployment — see the Model Cost Explorer tab for real per-model spend.
          </Typography>
        </CardContent>
      </Card>

      <Paper sx={{ p: 3 }}>
        <Typography variant="h6" gutterBottom>
          Supported Providers
        </Typography>
        <Stack direction="row" spacing={1} flexWrap="wrap" useFlexGap>
          <Chip label="OpenAI" />
          <Chip label="Anthropic" />
          <Chip label="Google Gemini" />
          <Chip label="Azure OpenAI" />
          <Chip label="AWS Bedrock" />
          <Chip label="DeepSeek" />
          <Chip label="Qwen" />
          <Chip label="Kimi" />
          <Chip label="Llama" />
          <Chip label="Ollama" />
        </Stack>
      </Paper>

      <Paper sx={{ p: 3 }}>
        <Stack direction="row" spacing={2} alignItems="flex-start">
          <InsightsIcon color="primary" />
          <Box>
            <Typography fontWeight={700}>Executive Insight</Typography>
            <Typography color="text.secondary">
              Combine this dashboard with Token Analytics and the Cost Optimization Advisor to identify
              high-cost workloads, optimize model routing, and improve AI cost efficiency.
            </Typography>
          </Box>
        </Stack>
      </Paper>
    </Stack>
  );
}
