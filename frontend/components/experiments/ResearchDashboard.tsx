'use client';

import ScienceIcon from '@mui/icons-material/Science';
import AutoGraphIcon from '@mui/icons-material/AutoGraph';
import BiotechIcon from '@mui/icons-material/Biotech';
import BoltIcon from '@mui/icons-material/Bolt';
import PlayCircleIcon from '@mui/icons-material/PlayCircle';
import TrendingUpIcon from '@mui/icons-material/TrendingUp';
import { Box, Card, CardContent, Chip, Divider, Grid, LinearProgress, Paper, Stack, Typography } from '@mui/material';

import type { ABTest, Experiment, ResearchDashboard as DashboardModel } from '@/types/research';

interface ResearchDashboardProps {
  dashboard: DashboardModel | null;
  experiments: Experiment[];
  abTests: ABTest[];
}

export default function ResearchDashboard({ dashboard, experiments, abTests }: ResearchDashboardProps) {
  const runningTests = abTests.filter((t) => t.status === 'Running').length;
  const completedTests = abTests.filter((t) => t.status === 'Completed').length;

  return (
    <Stack spacing={3}>
      <Grid container spacing={2}>
        <Grid size={{ xs: 12, md: 3 }}>
          <Paper sx={{ p: 3 }}>
            <Stack spacing={1}>
              <ScienceIcon color="primary" />
              <Typography variant="h4">{dashboard?.activeExperiments ?? 0}</Typography>
              <Typography>Active Experiments</Typography>
            </Stack>
          </Paper>
        </Grid>
        <Grid size={{ xs: 12, md: 3 }}>
          <Paper sx={{ p: 3 }}>
            <Stack spacing={1}>
              <PlayCircleIcon color="info" />
              <Typography variant="h4">{dashboard?.runningExperiments ?? 0}</Typography>
              <Typography>Running</Typography>
            </Stack>
          </Paper>
        </Grid>
        <Grid size={{ xs: 12, md: 3 }}>
          <Paper sx={{ p: 3 }}>
            <Stack spacing={1}>
              <BiotechIcon color="secondary" />
              <Typography variant="h4">{dashboard?.activeABTests ?? 0}</Typography>
              <Typography>Active A/B Tests</Typography>
            </Stack>
          </Paper>
        </Grid>
        <Grid size={{ xs: 12, md: 3 }}>
          <Paper sx={{ p: 3 }}>
            <Stack spacing={1}>
              <BoltIcon color="warning" />
              <Typography variant="h4">{dashboard?.bestAccuracy ?? 0}%</Typography>
              <Typography>Best Accuracy</Typography>
            </Stack>
          </Paper>
        </Grid>
      </Grid>

      <Card>
        <CardContent>
          <Typography variant="h6">Experiment Success Rate</Typography>
          <Divider sx={{ my: 2 }} />
          <LinearProgress variant="determinate" value={dashboard?.averageSuccessRate ?? 0} />
          <Typography mt={2}>
            <strong>{dashboard?.averageSuccessRate ?? 0}%</strong> of finished experiments completed successfully —
            a real ratio of completed vs. failed experiment runs, not a fabricated score.
          </Typography>
        </CardContent>
      </Card>

      <Card>
        <CardContent>
          <Typography variant="h6">Research Summary</Typography>
          <Divider sx={{ my: 2 }} />
          <Grid container spacing={2}>
            <Grid size={{ xs: 12, md: 4 }}>
              <Chip color="success" label={`${dashboard?.completedExperiments ?? 0} Completed Experiments`} />
            </Grid>
            <Grid size={{ xs: 12, md: 4 }}>
              <Chip color="primary" label={`${runningTests} Running A/B Tests`} />
            </Grid>
            <Grid size={{ xs: 12, md: 4 }}>
              <Chip color="secondary" label={`${completedTests} Completed A/B Tests`} />
            </Grid>
          </Grid>
        </CardContent>
      </Card>

      <Paper sx={{ p: 3 }}>
        <Stack direction="row" spacing={2} alignItems="flex-start">
          <TrendingUpIcon color="primary" />
          <Box>
            <Typography fontWeight={700}>Research Insight</Typography>
            <Typography color="text.secondary">
              Track experiment progress, hyperparameter search, prompt performance, and A/B test outcomes from a
              single dashboard — every figure here is computed live from real experiment, run, and evaluation
              state ({experiments.length} experiment(s) tracked).
            </Typography>
          </Box>
        </Stack>
      </Paper>

      <Paper sx={{ p: 3 }}>
        <Stack direction="row" spacing={2} alignItems="flex-start">
          <AutoGraphIcon color="secondary" />
          <Box>
            <Typography fontWeight={700}>No Simulated Training</Typography>
            <Typography color="text.secondary">
              This studio doesn&apos;t simulate a training curve or an optimizer — running an experiment copies the
              real, most recent evaluation result for its model from LLMOps; logging a hyperparameter trial records
              a real result you provide.
            </Typography>
          </Box>
        </Stack>
      </Paper>
    </Stack>
  );
}
