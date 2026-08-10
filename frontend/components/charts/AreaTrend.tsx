'use client';

import * as React from 'react';
import { Box, Paper, Typography, useTheme } from '@mui/material';
import {
  Area,
  AreaChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';

import { useVizMode } from '@/hooks/useVizMode';
import { vizTokens } from '@/theme/vizTokens';
import type { SeriesPoint } from '@/types/dashboard';

interface AreaTrendProps {
  data: SeriesPoint[];
  /** Which validated single-hue slot to use. */
  slot?: 0 | 1;
  /** Names the series — a single-series chart needs no legend box. */
  seriesLabel: string;
  valueSuffix?: string;
  height?: number;
}

const shortDate = (iso: string) =>
  new Date(iso).toLocaleDateString('en-US', { month: 'short', day: 'numeric' });

function ChartTooltip({
  active,
  payload,
  label,
  seriesLabel,
  valueSuffix,
}: {
  active?: boolean;
  payload?: Array<{ value: number }>;
  label?: string;
  seriesLabel: string;
  valueSuffix?: string;
}) {
  const theme = useTheme();
  if (!active || !payload?.length) return null;

  return (
    <Paper
      elevation={0}
      sx={{
        px: 1.5,
        py: 1,
        bgcolor: theme.palette.mode === 'dark' ? '#1E293B' : '#0F172A',
        border: '1px solid rgba(255,255,255,.12)',
        borderRadius: 2,
      }}
    >
      <Typography variant="caption" sx={{ color: 'rgba(255,255,255,.62)', display: 'block' }}>
        {label ? shortDate(label) : ''}
      </Typography>
      <Typography variant="body2" sx={{ color: '#fff', fontWeight: 700 }}>
        {payload[0].value.toLocaleString()}
        {valueSuffix ?? ''}{' '}
        <Box component="span" sx={{ fontWeight: 500, color: 'rgba(255,255,255,.68)' }}>
          {seriesLabel}
        </Box>
      </Typography>
    </Paper>
  );
}

export default function AreaTrend({
  data,
  slot = 0,
  seriesLabel,
  valueSuffix,
  height = 240,
}: AreaTrendProps) {
  const { mode } = useVizMode();
  const viz = vizTokens(mode);
  const color = viz.series[slot];
  const gradientId = React.useId();

  return (
    <Box sx={{ width: '100%', height }}>
      <ResponsiveContainer width="100%" height="100%">
        <AreaChart data={data} margin={{ top: 8, right: 8, left: -18, bottom: 0 }}>
          <defs>
            <linearGradient id={gradientId} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor={color} stopOpacity={0.32} />
              <stop offset="100%" stopColor={color} stopOpacity={0.02} />
            </linearGradient>
          </defs>

          <CartesianGrid stroke={viz.grid} strokeDasharray="3 3" vertical={false} />

          <XAxis
            dataKey="date"
            tickFormatter={shortDate}
            tick={{ fontSize: 11, fill: viz.muted }}
            axisLine={{ stroke: viz.axis }}
            tickLine={false}
            minTickGap={22}
          />
          <YAxis
            tick={{ fontSize: 11, fill: viz.muted }}
            axisLine={false}
            tickLine={false}
            width={44}
          />

          <Tooltip
            cursor={{ stroke: color, strokeWidth: 1, strokeDasharray: '4 4' }}
            content={<ChartTooltip seriesLabel={seriesLabel} valueSuffix={valueSuffix} />}
          />

          <Area
            // Linear, not a spline: these are daily counts, and a smoothed
            // curve draws volume on days that had none.
            type="linear"
            dataKey="value"
            stroke={color}
            strokeWidth={2}
            fill={`url(#${gradientId})`}
            // ≥8px hover target on the active point
            activeDot={{ r: 4.5, strokeWidth: 2, stroke: viz.surface, fill: color }}
            animationDuration={900}
            animationEasing="ease-out"
          />
        </AreaChart>
      </ResponsiveContainer>
    </Box>
  );
}
