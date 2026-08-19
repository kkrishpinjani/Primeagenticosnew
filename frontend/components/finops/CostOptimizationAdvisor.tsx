'use client';

import * as React from 'react';
import AutoAwesomeIcon from '@mui/icons-material/AutoAwesome';
import LightbulbIcon from '@mui/icons-material/Lightbulb';
import SavingsIcon from '@mui/icons-material/Savings';
import TrendingUpIcon from '@mui/icons-material/TrendingUp';
import WarningAmberIcon from '@mui/icons-material/WarningAmber';
import { Box, Card, CardContent, Chip, Divider, Grid, LinearProgress, Paper, Stack, Typography } from '@mui/material';

import { EmptyState } from '@/components/common/StateViews';
import type { CapacityForecast, OptimizationRecommendation } from '@/types/finops';

interface CostOptimizationAdvisorProps {
  recommendations: OptimizationRecommendation[];
  forecasts: CapacityForecast[];
}

function priorityColor(priority: OptimizationRecommendation['priority']): 'success' | 'warning' | 'error' {
  switch (priority) {
    case 'Low':
      return 'success';
    case 'Medium':
      return 'warning';
    case 'High':
    case 'Critical':
      return 'error';
  }
}

export default function CostOptimizationAdvisor({ recommendations, forecasts }: CostOptimizationAdvisorProps) {
  const totalSavings = recommendations.reduce((total, r) => total + r.estimatedMonthlySavings, 0);
  const monthly = forecasts.find((f) => f.period === 'Monthly');

  return (
    <Stack spacing={3}>
      <Box display="flex" justifyContent="space-between" alignItems="center">
        <Typography variant="h6">Cost Optimization Advisor</Typography>
        <Chip icon={<AutoAwesomeIcon />} label="AI Recommendations" color="primary" />
      </Box>

      <Grid container spacing={2}>
        <Grid size={{ xs: 12, md: 3 }}>
          <Paper sx={{ p: 3 }}>
            <Typography variant="h4">${totalSavings.toFixed(0)}</Typography>
            <Typography>Monthly Savings</Typography>
          </Paper>
        </Grid>
        <Grid size={{ xs: 12, md: 3 }}>
          <Paper sx={{ p: 3 }}>
            <Typography variant="h4">${(monthly?.projectedCost ?? 0).toFixed(0)}</Typography>
            <Typography>Forecast Cost (Monthly)</Typography>
          </Paper>
        </Grid>
        <Grid size={{ xs: 12, md: 3 }}>
          <Paper sx={{ p: 3 }}>
            <Typography variant="h4">{(monthly?.projectedRequests ?? 0).toLocaleString()}</Typography>
            <Typography>Forecast Requests (Monthly)</Typography>
          </Paper>
        </Grid>
        <Grid size={{ xs: 12, md: 3 }}>
          <Paper sx={{ p: 3 }}>
            <Typography variant="h4">{(monthly?.projectedGpuUtilization ?? 0).toFixed(0)}%</Typography>
            <Typography>GPU Utilization</Typography>
          </Paper>
        </Grid>
      </Grid>

      <Card>
        <CardContent>
          <Typography variant="h6">Optimization Recommendations</Typography>
          <Divider sx={{ my: 2 }} />
          {recommendations.length === 0 ? (
            <EmptyState title="No recommendations yet" description="Recommendations are computed from real usage patterns as they accumulate." dense />
          ) : (
            <Stack spacing={2}>
              {recommendations.map((item) => (
                <Paper key={item.recommendationId} sx={{ p: 3 }}>
                  <Stack spacing={2}>
                    <Stack direction="row" justifyContent="space-between" alignItems="center">
                      <Typography fontWeight={700}>{item.title}</Typography>
                      <Chip color={priorityColor(item.priority)} label={item.priority} />
                    </Stack>
                    <Typography color="text.secondary">{item.description}</Typography>
                    <Stack direction="row" spacing={2} flexWrap="wrap" useFlexGap>
                      <Chip icon={<SavingsIcon />} label={`$${item.estimatedMonthlySavings.toFixed(0)} / month`} />
                      <Chip label={item.category} />
                    </Stack>
                  </Stack>
                </Paper>
              ))}
            </Stack>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardContent>
          <Typography variant="h6">Capacity Forecast</Typography>
          <Divider sx={{ my: 2 }} />
          <Stack spacing={3}>
            {forecasts.map((item) => (
              <Paper key={item.forecastId} sx={{ p: 3 }}>
                <Stack spacing={2}>
                  <Typography fontWeight={700}>{item.period}</Typography>
                  <Grid container spacing={2}>
                    <Grid size={{ xs: 12, md: 3 }}>
                      <Typography>Requests</Typography>
                      <Typography variant="h6">{item.projectedRequests.toLocaleString()}</Typography>
                    </Grid>
                    <Grid size={{ xs: 12, md: 3 }}>
                      <Typography>Tokens</Typography>
                      <Typography variant="h6">{item.projectedTokens.toLocaleString()}</Typography>
                    </Grid>
                    <Grid size={{ xs: 12, md: 3 }}>
                      <Typography>Cost</Typography>
                      <Typography variant="h6">${item.projectedCost.toFixed(0)}</Typography>
                    </Grid>
                    <Grid size={{ xs: 12, md: 3 }}>
                      <Typography>GPU</Typography>
                      <Typography variant="h6">{item.projectedGpuUtilization}%</Typography>
                    </Grid>
                  </Grid>
                  <LinearProgress variant="determinate" value={Math.min(item.projectedGpuUtilization, 100)} />
                </Stack>
              </Paper>
            ))}
          </Stack>
          <Typography variant="caption" color="text.secondary" sx={{ mt: 2, display: 'block' }}>
            Projections extrapolate this platform's real historical daily average across each period's real day
            count. GPU utilization is held flat at its current real value — there's no historical series yet to
            extrapolate a trend from.
          </Typography>
        </CardContent>
      </Card>

      <Paper sx={{ p: 3 }}>
        <Stack direction="row" spacing={2}>
          <LightbulbIcon color="primary" />
          <Box>
            <Typography fontWeight={700}>AI Optimization Guidance</Typography>
            <Typography color="text.secondary">
              Prioritize migrating repetitive workloads to smaller models, enable prompt caching, batch
              low-priority requests, and monitor GPU utilization to maximize infrastructure efficiency and reduce
              operating costs.
            </Typography>
          </Box>
        </Stack>
      </Paper>

      <Paper sx={{ p: 3 }}>
        <Stack direction="row" spacing={2} alignItems="center">
          <TrendingUpIcon color="success" />
          <Typography>
            Estimated optimization opportunity: <strong>${totalSavings.toFixed(0)}</strong> per month.
          </Typography>
        </Stack>
        {(monthly?.projectedGpuUtilization ?? 0) > 85 && (
          <Stack direction="row" spacing={2} mt={2} alignItems="center">
            <WarningAmberIcon color="warning" />
            <Typography>GPU utilization is projected to exceed recommended operating levels.</Typography>
          </Stack>
        )}
      </Paper>
    </Stack>
  );
}
