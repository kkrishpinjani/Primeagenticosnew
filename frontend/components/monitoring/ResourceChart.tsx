'use client';

import { Box, Stack, Typography } from '@mui/material';
import {
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';

import { useVizMode } from '@/hooks/useVizMode';
import { vizTokens } from '@/theme/vizTokens';

interface Point {
  at: string;
  cpu: number;
  memory: number;
}

const clock = (iso: string) =>
  new Date(iso).toLocaleTimeString('en-GB', { hour12: false, minute: '2-digit', second: '2-digit' });

/**
 * CPU and memory share one chart because both are percentages of the same
 * scale — this is a single axis, not a dual-axis chart. Two series means a
 * legend is required, and each is direct-labelled with its live value above.
 */
export default function ResourceChart({ data }: { data: Point[] }) {
  const { mode } = useVizMode();
  const viz = vizTokens(mode);
  const latest = data.at(-1);

  return (
    <Stack spacing={1.5} sx={{ height: '100%' }}>
      <Stack direction="row" spacing={3}>
        {(
          [
            { key: 'cpu', label: 'CPU', color: viz.series[0], value: latest?.cpu },
            { key: 'memory', label: 'Memory', color: viz.series[1], value: latest?.memory },
          ] as const
        ).map((s) => (
          <Stack key={s.key} direction="row" spacing={1} alignItems="center">
            <Box sx={{ width: 9, height: 9, borderRadius: '50%', bgcolor: s.color }} />
            <Typography variant="caption" sx={{ color: 'text.secondary' }}>
              {s.label}
            </Typography>
            <Typography
              variant="body2"
              sx={{ fontWeight: 700, fontVariantNumeric: 'tabular-nums' }}
            >
              {s.value != null ? `${s.value.toFixed(1)}%` : '—'}
            </Typography>
          </Stack>
        ))}
      </Stack>

      <Box sx={{ flex: 1, minHeight: 200 }}>
        <ResponsiveContainer width="100%" height="100%">
          <LineChart data={data} margin={{ top: 4, right: 8, left: -8, bottom: 0 }}>
            <CartesianGrid stroke={viz.grid} strokeDasharray="3 3" vertical={false} />
            <XAxis
              dataKey="at"
              tickFormatter={clock}
              tick={{ fontSize: 10, fill: viz.muted }}
              axisLine={{ stroke: viz.axis }}
              tickLine={false}
              minTickGap={40}
            />
            <YAxis
              domain={[0, 100]}
              ticks={[0, 25, 50, 75, 100]}
              // Format the tick rather than using `unit`, which appends the
              // suffix outside the measured width and clips the number away.
              tickFormatter={(v) => `${v}%`}
              tick={{ fontSize: 10, fill: viz.muted }}
              axisLine={false}
              tickLine={false}
              width={48}
            />
            <Tooltip
              contentStyle={{
                background: viz.tooltipBg,
                border: `1px solid ${viz.tooltipBorder}`,
                borderRadius: 8,
                fontSize: 12,
              }}
              labelStyle={{ color: 'rgba(255,255,255,.65)' }}
              itemStyle={{ color: '#fff' }}
              labelFormatter={(v) => clock(String(v))}
              formatter={(value: number, name: string) => [`${value.toFixed(1)}%`, name]}
            />
            <Line
              type="monotone"
              dataKey="cpu"
              name="CPU"
              stroke={viz.series[0]}
              strokeWidth={2}
              dot={false}
              isAnimationActive={false}
            />
            <Line
              type="monotone"
              dataKey="memory"
              name="Memory"
              stroke={viz.series[1]}
              strokeWidth={2}
              dot={false}
              isAnimationActive={false}
            />
          </LineChart>
        </ResponsiveContainer>
      </Box>
    </Stack>
  );
}
