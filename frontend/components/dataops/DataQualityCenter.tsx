'use client';

import * as React from 'react';
import AutoGraphIcon from '@mui/icons-material/AutoGraph';
import CheckCircleIcon from '@mui/icons-material/CheckCircle';
import ErrorIcon from '@mui/icons-material/Error';
import InsightsIcon from '@mui/icons-material/Insights';
import WarningIcon from '@mui/icons-material/Warning';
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
import type { DataQualityMetric } from '@/types/dataops';

interface DataQualityCenterProps {
  metrics: DataQualityMetric[];
}

function statusColor(status: DataQualityMetric['status']): 'success' | 'primary' | 'warning' | 'error' {
  switch (status) {
    case 'Excellent':
      return 'success';
    case 'Good':
      return 'primary';
    case 'Warning':
      return 'warning';
    case 'Critical':
      return 'error';
  }
}

export default function DataQualityCenter({ metrics }: DataQualityCenterProps) {
  const averageScore = metrics.length === 0 ? 0 : metrics.reduce((total, m) => total + m.overallScore, 0) / metrics.length;
  const excellent = metrics.filter((m) => m.status === 'Excellent').length;
  const warnings = metrics.filter((m) => m.status === 'Warning').length;
  const critical = metrics.filter((m) => m.status === 'Critical').length;

  return (
    <Stack spacing={3}>
      <Box display="flex" justifyContent="space-between" alignItems="center">
        <Typography variant="h6">Data Quality Center</Typography>
        <Chip icon={<AutoGraphIcon />} label="Quality Monitoring" color="primary" />
      </Box>

      <Grid container spacing={2}>
        <Grid size={{ xs: 6, md: 3 }}>
          <Paper sx={{ p: 3 }}>
            <Typography variant="h4">{averageScore.toFixed(1)}%</Typography>
            <Typography>Average Score</Typography>
          </Paper>
        </Grid>
        <Grid size={{ xs: 6, md: 3 }}>
          <Paper sx={{ p: 3 }}>
            <Typography variant="h4">{excellent}</Typography>
            <Typography>Excellent</Typography>
          </Paper>
        </Grid>
        <Grid size={{ xs: 6, md: 3 }}>
          <Paper sx={{ p: 3 }}>
            <Typography variant="h4">{warnings}</Typography>
            <Typography>Warnings</Typography>
          </Paper>
        </Grid>
        <Grid size={{ xs: 6, md: 3 }}>
          <Paper sx={{ p: 3 }}>
            <Typography variant="h4">{critical}</Typography>
            <Typography>Critical</Typography>
          </Paper>
        </Grid>
      </Grid>

      <Card>
        <CardContent>
          <Typography variant="h6">Dataset Quality Metrics</Typography>
          <Divider sx={{ my: 2 }} />
          {metrics.length === 0 ? (
            <EmptyState
              title="No quality metrics yet"
              description="Register data assets in the catalog — quality scores are computed live from their real metadata."
              dense
            />
          ) : (
            <Table>
              <TableHead>
                <TableRow>
                  <TableCell>Asset</TableCell>
                  <TableCell>Completeness</TableCell>
                  <TableCell>Accuracy</TableCell>
                  <TableCell>Consistency</TableCell>
                  <TableCell>Freshness</TableCell>
                  <TableCell>Validity</TableCell>
                  <TableCell>Duplicates</TableCell>
                  <TableCell width={180}>Overall</TableCell>
                  <TableCell>Status</TableCell>
                </TableRow>
              </TableHead>
              <TableBody>
                {metrics.map((metric) => (
                  <TableRow key={metric.metricId} hover>
                    <TableCell>
                      <Typography fontWeight={700} sx={{ fontFamily: 'monospace', fontSize: '0.8rem' }}>
                        {metric.assetId}
                      </Typography>
                    </TableCell>
                    <TableCell>{metric.completeness}%</TableCell>
                    <TableCell>{metric.accuracy}%</TableCell>
                    <TableCell>{metric.consistency}%</TableCell>
                    <TableCell>{metric.freshness}%</TableCell>
                    <TableCell>{metric.validity}%</TableCell>
                    <TableCell>{metric.duplicateRate}%</TableCell>
                    <TableCell>
                      <Stack spacing={0.5}>
                        <LinearProgress variant="determinate" value={metric.overallScore} color={statusColor(metric.status)} />
                        <Typography variant="caption">{metric.overallScore}%</Typography>
                      </Stack>
                    </TableCell>
                    <TableCell>
                      <Chip size="small" color={statusColor(metric.status)} label={metric.status} />
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>

      <Paper sx={{ p: 3 }}>
        <Stack direction="row" spacing={2} alignItems="flex-start">
          <InsightsIcon color="primary" />
          <Box>
            <Typography fontWeight={700}>Data Quality Guidance</Typography>
            <Typography color="text.secondary">
              Maintain high completeness, freshness, and consistency before indexing data into vector databases or
              exposing it to LLM-based applications. Poor data quality directly impacts RAG accuracy, analytics, and
              downstream AI performance.
            </Typography>
          </Box>
        </Stack>
      </Paper>

      {metrics.length > 0 && (
        <Paper sx={{ p: 3 }}>
          <Stack direction="row" spacing={2} flexWrap="wrap" useFlexGap>
            <Chip icon={<CheckCircleIcon />} color="success" label={`${excellent} Excellent`} />
            <Chip icon={<WarningIcon />} color="warning" label={`${warnings} Warning`} />
            <Chip icon={<ErrorIcon />} color="error" label={`${critical} Critical`} />
          </Stack>
        </Paper>
      )}
    </Stack>
  );
}
