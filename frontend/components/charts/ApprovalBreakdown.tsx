'use client';

import { Box, Stack, Typography } from '@mui/material';
import { motion } from 'framer-motion';

import { useVizMode } from '@/hooks/useVizMode';
import { APPROVAL_ORDER, approvalRole, vizTokens } from '@/theme/vizTokens';
import type { NamedValue } from '@/types/dashboard';

/**
 * Approvals by state.
 *
 * Deliberately not a donut: the distribution is extremely skewed (128 vs 3),
 * which a pie renders as one blob and three invisible slivers. A proportion bar
 * plus a directly-labelled row per state reads the magnitudes accurately.
 *
 * Every state carries its name and count as text, so the status colours are
 * reinforcement, never the sole encoding — which is what lets `warning` and
 * `serious` be used on the light surface at all (both sit below 3:1 there).
 * Segments render in APPROVAL_ORDER; that order is what keeps adjacent pairs
 * above the CVD and normal-vision floors.
 */
export default function ApprovalBreakdown({ data }: { data: NamedValue[] }) {
  const { mode } = useVizMode();
  const viz = vizTokens(mode);

  const byName = new Map(data.map((d) => [d.name, d.value]));
  const rows = APPROVAL_ORDER.map((name) => ({
    name,
    value: byName.get(name) ?? 0,
    color: viz.status[approvalRole[name]],
  }));

  const total = rows.reduce((sum, r) => sum + r.value, 0) || 1;

  return (
    <Stack spacing={2.5}>
      {/* Proportion bar — 2px surface gaps separate adjacent segments */}
      <Stack direction="row" spacing="2px" sx={{ height: 10, borderRadius: 999, overflow: 'hidden' }}>
        {rows
          .filter((r) => r.value > 0)
          .map((r, i) => (
            <Box
              key={r.name}
              component={motion.div}
              initial={{ flexGrow: 0, opacity: 0 }}
              animate={{ flexGrow: r.value, opacity: 1 }}
              transition={{ duration: 0.7, delay: 0.1 + i * 0.08, ease: [0.22, 1, 0.36, 1] }}
              title={`${r.name}: ${r.value}`}
              sx={{ bgcolor: r.color, flexBasis: 0, minWidth: 3 }}
            />
          ))}
      </Stack>

      <Stack spacing={1.25}>
        {rows.map((r, i) => {
          const pct = ((r.value / total) * 100).toFixed(1);
          return (
            <Stack
              key={r.name}
              component={motion.div}
              initial={{ opacity: 0, x: -8 }}
              animate={{ opacity: 1, x: 0 }}
              transition={{ duration: 0.3, delay: 0.18 + i * 0.06 }}
              direction="row"
              alignItems="center"
              spacing={1.25}
            >
              <Box
                sx={{ width: 9, height: 9, borderRadius: '50%', bgcolor: r.color, flexShrink: 0 }}
              />
              <Typography variant="body2" sx={{ flex: 1, fontWeight: 550 }}>
                {r.name}
              </Typography>
              <Typography
                variant="caption"
                sx={{ color: 'text.disabled', fontVariantNumeric: 'tabular-nums' }}
              >
                {pct}%
              </Typography>
              <Typography
                variant="body2"
                sx={{ fontWeight: 700, minWidth: 40, textAlign: 'right', fontVariantNumeric: 'tabular-nums' }}
              >
                {r.value.toLocaleString()}
              </Typography>
            </Stack>
          );
        })}
      </Stack>
    </Stack>
  );
}
