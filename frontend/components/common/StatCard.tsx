'use client';

import { Box, Card, CardContent, Skeleton, Stack, Typography } from '@mui/material';
import ArrowDownwardIcon from '@mui/icons-material/ArrowDownward';
import ArrowUpwardIcon from '@mui/icons-material/ArrowUpward';
import RemoveIcon from '@mui/icons-material/Remove';
import type { SvgIconComponent } from '@mui/icons-material';
import { motion } from 'framer-motion';

import { useCountUp } from '@/hooks/useCountUp';
import type { StatusTone, Trend } from '@/types/dashboard';

interface StatCardProps {
  title: string;
  value: number;
  unit?: string;
  change?: number;
  trend?: Trend;
  icon: SvgIconComponent;
  tone?: StatusTone;
  index?: number;
  loading?: boolean;
}

/** Decimals only where the metric actually has them (e.g. 24.7 GB). */
const decimalsFor = (v: number) => (Number.isInteger(v) ? 0 : 1);

export default function StatCard({
  title,
  value,
  unit,
  change,
  trend = 'neutral',
  icon: Icon,
  tone = 'primary',
  index = 0,
  loading = false,
}: StatCardProps) {
  const display = useCountUp(value, 1100, decimalsFor(value));

  if (loading) {
    return (
      <Card sx={{ height: '100%' }}>
        <CardContent>
          <Stack direction="row" justifyContent="space-between" alignItems="flex-start">
            <Skeleton variant="text" width={110} height={18} />
            <Skeleton variant="rounded" width={38} height={38} />
          </Stack>
          <Skeleton variant="text" width={92} height={44} sx={{ mt: 1.5 }} />
          <Skeleton variant="text" width={132} height={16} />
        </CardContent>
      </Card>
    );
  }

  const TrendIcon =
    trend === 'up' ? ArrowUpwardIcon : trend === 'down' ? ArrowDownwardIcon : RemoveIcon;

  // "Good" is direction-dependent per metric, so the caller sets the trend and
  // we colour strictly by direction; the arrow icon carries the meaning too.
  const trendColor =
    trend === 'up' ? 'success.main' : trend === 'down' ? 'error.main' : 'text.disabled';

  return (
    <Card
      component={motion.div}
      initial={{ opacity: 0, y: 18 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.42, delay: index * 0.07, ease: [0.22, 1, 0.36, 1] }}
      whileHover={{ y: -4 }}
      sx={(t) => ({
        height: '100%',
        position: 'relative',
        overflow: 'hidden',
        '&:hover': {
          borderColor: `rgba(${t.vars.palette[tone].mainChannel} / 0.42)`,
          boxShadow: `0 12px 28px rgba(${t.vars.palette[tone].mainChannel} / 0.16)`,
        },
      })}
    >
      {/* Tone accent along the top edge */}
      <Box
        sx={(t) => ({
          position: 'absolute',
          inset: '0 0 auto 0',
          height: 3,
          background: `linear-gradient(90deg, rgba(${t.vars.palette[tone].mainChannel} / 1), rgba(${t.vars.palette[tone].mainChannel} / 0))`,
        })}
      />

      <CardContent>
        <Stack direction="row" justifyContent="space-between" alignItems="flex-start" spacing={1}>
          <Typography
            variant="body2"
            sx={{ color: 'text.secondary', fontWeight: 600, pt: 0.5 }}
          >
            {title}
          </Typography>
          <Box
            sx={(t) => ({
              width: 38,
              height: 38,
              flexShrink: 0,
              borderRadius: 2,
              display: 'grid',
              placeItems: 'center',
              color: t.vars.palette[tone].main,
              bgcolor: `rgba(${t.vars.palette[tone].mainChannel} / 0.1)`,
            })}
          >
            <Icon sx={{ fontSize: 20 }} />
          </Box>
        </Stack>

        <Stack direction="row" alignItems="baseline" spacing={0.75} sx={{ mt: 1.25 }}>
          <Typography variant="h3" sx={{ fontWeight: 750, letterSpacing: '-0.03em' }}>
            {display}
          </Typography>
          {unit && (
            <Typography variant="subtitle1" sx={{ color: 'text.secondary', fontWeight: 600 }}>
              {unit}
            </Typography>
          )}
        </Stack>

        {change != null && (
          <Stack direction="row" alignItems="center" spacing={0.5} sx={{ mt: 0.75 }}>
            <TrendIcon sx={{ fontSize: 14, color: trendColor }} />
            <Typography variant="caption" sx={{ color: trendColor, fontWeight: 700 }}>
              {Math.abs(change).toFixed(1)}%
            </Typography>
            <Typography variant="caption" sx={{ color: 'text.disabled' }}>
              vs last week
            </Typography>
          </Stack>
        )}
      </CardContent>
    </Card>
  );
}
