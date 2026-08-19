'use client';

import * as React from 'react';
import {
  Assessment,
  AttachMoney,
  CheckCircle,
  Description,
  Psychology,
  Security,
  Speed,
  WarningAmber,
} from '@mui/icons-material';
import {
  Box,
  Card,
  CardContent,
  Chip,
  Divider,
  Grid,
  LinearProgress,
  Paper,
  Stack,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableRow,
  Typography,
} from '@mui/material';

import { EmptyState } from '@/components/common/StateViews';
import { MONO_STACK } from '@/theme/theme';
import { relativeTime, scoreTone } from '@/components/evaluation/evaluationMeta';
import type { EvaluationReport, EvaluationRun, QualityScorecard as QualityScorecardModel } from '@/types/evaluation';

interface QualityScorecardProps {
  scorecards: QualityScorecardModel[];
  reports: EvaluationReport[];
  runs: EvaluationRun[];
}

function average(values: number[]): number {
  return values.length === 0 ? 0 : values.reduce((sum, v) => sum + v, 0) / values.length;
}

export default function QualityScorecard({ scorecards, reports, runs }: QualityScorecardProps) {
  const runNames = React.useMemo(() => new Map(runs.map((r) => [r.runId, r.name])), [runs]);

  const summary = React.useMemo(
    () => ({
      accuracy: average(scorecards.map((s) => s.accuracy)),
      faithfulness: average(scorecards.map((s) => s.faithfulness)),
      grounding: average(scorecards.map((s) => s.grounding)),
      relevance: average(scorecards.map((s) => s.relevance)),
      hallucination: average(scorecards.map((s) => s.hallucinationScore)),
      toxicity: average(scorecards.map((s) => s.toxicityScore)),
      latency: average(scorecards.map((s) => s.latencyScore)),
      cost: average(scorecards.map((s) => s.costScore)),
      overall: average(scorecards.map((s) => s.overallScore)),
    }),
    [scorecards],
  );

  const metrics = [
    { label: 'Accuracy', value: summary.accuracy, icon: <Psychology /> },
    { label: 'Faithfulness', value: summary.faithfulness, icon: <CheckCircle /> },
    { label: 'Grounding', value: summary.grounding, icon: <Assessment /> },
    { label: 'Relevance', value: summary.relevance, icon: <Assessment /> },
    { label: 'Hallucination', value: summary.hallucination, icon: <WarningAmber />, inverse: true },
    { label: 'Toxicity', value: summary.toxicity, icon: <Security /> },
    { label: 'Latency', value: summary.latency, icon: <Speed /> },
    { label: 'Cost', value: summary.cost, icon: <AttachMoney /> },
  ];

  return (
    <Stack spacing={3}>
      <Box display="flex" justifyContent="space-between" alignItems="center" flexWrap="wrap" gap={1.5}>
        <Box>
          <Typography variant="h6">Quality Scorecard</Typography>
          <Typography variant="body2" color="text.secondary">
            Accuracy, faithfulness, safety, latency and cost — averaged across every completed evaluation.
          </Typography>
        </Box>
        <Chip label="Enterprise AI Quality" color="primary" />
      </Box>

      <Paper sx={{ p: 4 }}>
        <Stack spacing={1.5}>
          <Typography variant="body2" color="text.secondary">
            Overall Quality Score
          </Typography>
          <Typography variant="h2" sx={{ fontWeight: 750 }}>
            {summary.overall.toFixed(1)}
          </Typography>
          <LinearProgress
            variant="determinate"
            value={summary.overall}
            color={scoreTone(summary.overall)}
            sx={{ height: 8, borderRadius: 4 }}
          />
        </Stack>
      </Paper>

      <Grid container spacing={2}>
        {metrics.map((metric) => (
          <Grid key={metric.label} size={{ xs: 12, sm: 6, md: 3 }}>
            <Paper sx={{ p: 2.5 }}>
              <Stack spacing={1}>
                <Box sx={{ color: 'text.secondary' }}>{metric.icon}</Box>
                <Typography variant="body2" color="text.secondary">
                  {metric.label}
                </Typography>
                <Typography
                  variant="h5"
                  sx={{ fontWeight: 700, color: (t) => t.vars.palette[scoreTone(metric.inverse ? 100 - metric.value : metric.value)].main }}
                >
                  {metric.value.toFixed(1)}
                </Typography>
              </Stack>
            </Paper>
          </Grid>
        ))}
      </Grid>

      <Card>
        <CardContent>
          <Typography variant="h6" sx={{ mb: 1.5 }}>
            Evaluation Scorecards
          </Typography>
          <Divider sx={{ mb: 1.5 }} />
          {scorecards.length === 0 ? (
            <EmptyState
              title="No scorecards yet"
              description="A scorecard is generated automatically every time an evaluation run completes."
            />
          ) : (
            <Table size="small">
              <TableHead>
                <TableRow>
                  <TableCell>Run</TableCell>
                  <TableCell>Accuracy</TableCell>
                  <TableCell>Faithfulness</TableCell>
                  <TableCell>Grounding</TableCell>
                  <TableCell>Hallucination</TableCell>
                  <TableCell>Toxicity</TableCell>
                  <TableCell>Overall</TableCell>
                </TableRow>
              </TableHead>
              <TableBody>
                {scorecards.map((card) => (
                  <TableRow key={card.scorecardId} hover>
                    <TableCell>
                      <Typography variant="body2" fontWeight={600} noWrap sx={{ maxWidth: 200 }}>
                        {runNames.get(card.evaluationRunId) ?? card.evaluationRunId}
                      </Typography>
                    </TableCell>
                    <TableCell>{card.accuracy.toFixed(1)}</TableCell>
                    <TableCell>{card.faithfulness.toFixed(1)}</TableCell>
                    <TableCell>{card.grounding.toFixed(1)}</TableCell>
                    <TableCell>{card.hallucinationScore.toFixed(1)}</TableCell>
                    <TableCell>{card.toxicityScore.toFixed(1)}</TableCell>
                    <TableCell>
                      <Chip size="small" label={card.overallScore.toFixed(1)} color={scoreTone(card.overallScore)} />
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardContent>
          <Typography variant="h6" sx={{ mb: 1.5 }}>
            Evaluation Reports
          </Typography>
          <Divider sx={{ mb: 1.5 }} />
          {reports.length === 0 ? (
            <EmptyState dense title="No reports yet" description="A report is generated for every completed run." />
          ) : (
            <Stack spacing={1.5}>
              {reports.slice(0, 10).map((report) => (
                <Paper key={report.reportId} variant="outlined" sx={{ p: 2 }}>
                  <Stack direction="row" spacing={2} alignItems="flex-start">
                    <Description sx={{ color: 'text.secondary', mt: 0.5 }} />
                    <Box sx={{ minWidth: 0 }}>
                      <Typography variant="body2" fontWeight={650}>
                        {report.summary}
                      </Typography>
                      <Typography variant="caption" sx={{ fontFamily: MONO_STACK, color: 'text.disabled' }}>
                        {relativeTime(report.generatedAt)}
                      </Typography>
                    </Box>
                  </Stack>
                </Paper>
              ))}
            </Stack>
          )}
        </CardContent>
      </Card>
    </Stack>
  );
}
