import type { ThemeMode } from '@/theme/theme';

/**
 * Chart color tokens.
 *
 * Every value below was checked with the palette validator against the actual
 * card surfaces this app renders on (#FFFFFF light, #0F1424 dark) — not eyeballed.
 *
 *  - `series`: single-hue sequential slots. Each time-series chart uses exactly
 *    one, so they are never compared inside a chart; two appear on the dashboard
 *    at once, hence a second hue. Both clear the lightness band, chroma floor and
 *    3:1 surface contrast in both modes.
 *
 *  - `status`: the fixed status palette. Approved/Pending/Rejected/Escalated map
 *    to good/warning/critical/serious. That ORDER is load-bearing: on the
 *    adjacent pairlist it clears CVD separation (worst ΔE 11.3 protan) and the
 *    normal-vision floor (worst ΔE 15.7). Reordering it — putting `serious` next
 *    to `warning`, or `critical` next to `good` — breaks both gates.
 *    On the light surface `warning` and `serious` fall below 3:1, so every
 *    segment that uses them must carry a visible text label. Never color alone.
 */
export interface VizTokens {
  series: [string, string];
  status: { good: string; warning: string; critical: string; serious: string };
  grid: string;
  axis: string;
  muted: string;
  surface: string;
  tooltipBg: string;
  tooltipBorder: string;
}

const LIGHT: VizTokens = {
  series: ['#4F46E5', '#EB6834'],
  status: { good: '#0CA30C', warning: '#FAB219', critical: '#D03B3B', serious: '#EC835A' },
  grid: '#E8EAF0',
  axis: '#C3C6D0',
  muted: '#8A8F9E',
  surface: '#FFFFFF',
  tooltipBg: '#0F172A',
  tooltipBorder: 'rgba(255,255,255,.12)',
};

const DARK: VizTokens = {
  series: ['#7079F3', '#D95926'],
  status: { good: '#0CA30C', warning: '#FAB219', critical: '#D03B3B', serious: '#EC835A' },
  grid: 'rgba(148,163,184,.14)',
  axis: 'rgba(148,163,184,.28)',
  muted: '#8A8F9E',
  surface: '#0F1424',
  tooltipBg: '#1E293B',
  tooltipBorder: 'rgba(255,255,255,.14)',
};

export const vizTokens = (mode: ThemeMode): VizTokens => (mode === 'dark' ? DARK : LIGHT);

/** Approval status → status-palette role. Order matters; see note above. */
export const APPROVAL_ORDER = ['Approved', 'Pending', 'Rejected', 'Escalated'] as const;

export const approvalRole: Record<string, keyof VizTokens['status']> = {
  Approved: 'good',
  Pending: 'warning',
  Rejected: 'critical',
  Escalated: 'serious',
};
