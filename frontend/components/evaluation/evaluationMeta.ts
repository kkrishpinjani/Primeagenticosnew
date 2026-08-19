'use client';

import CheckCircleIcon from '@mui/icons-material/CheckCircle';
import ErrorOutlineIcon from '@mui/icons-material/ErrorOutline';
import RemoveIcon from '@mui/icons-material/Remove';
import TrendingDownIcon from '@mui/icons-material/TrendingDown';
import TrendingUpIcon from '@mui/icons-material/TrendingUp';
import type { SvgIconComponent } from '@mui/icons-material';

import type { EvaluationStatus } from '@/types/evaluation';

type Tone = 'default' | 'primary' | 'secondary' | 'success' | 'warning' | 'error' | 'info';

/** One mapping of run status to colour, shared by every evaluation panel. */
export const EVAL_STATUS_TONE: Record<EvaluationStatus, Tone> = {
  Pending: 'default',
  Running: 'primary',
  Completed: 'success',
  Failed: 'error',
  Cancelled: 'default',
};

export const TREND_ICON: Record<'Up' | 'Down' | 'Stable', SvgIconComponent> = {
  Up: TrendingUpIcon,
  Down: TrendingDownIcon,
  Stable: RemoveIcon,
};

export const TREND_TONE: Record<'Up' | 'Down' | 'Stable', 'success' | 'error' | 'disabled'> = {
  Up: 'success',
  Down: 'error',
  Stable: 'disabled',
};

/** 0-100 quality score → a traffic-light tone, used for scorecards and
 * leaderboard chips alike so a "good" number reads the same colour everywhere. */
export function scoreTone(score: number): 'success' | 'warning' | 'error' {
  if (score >= 80) return 'success';
  if (score >= 50) return 'warning';
  return 'error';
}

export const PassFailIcon = { pass: CheckCircleIcon, fail: ErrorOutlineIcon };

// Reused verbatim from the Runtime Operations Center — the same formatting
// rules apply to an evaluation run's duration/timestamp as to a workflow run's.
export { formatDuration, formatTimestamp, relativeTime } from '@/components/runtime/runtimeMeta';
