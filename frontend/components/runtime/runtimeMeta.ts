'use client';

import type { LogLevel, RuntimeStatus, Severity } from '@/types/runtime';

type Tone = 'default' | 'primary' | 'secondary' | 'success' | 'warning' | 'error' | 'info';

/** One mapping of runtime status to colour, shared by every runtime panel. */
export const STATUS_TONE: Record<RuntimeStatus, Tone> = {
  Queued: 'default',
  Running: 'primary',
  Paused: 'warning',
  Waiting: 'warning',
  AwaitingApproval: 'warning',
  Completed: 'success',
  Failed: 'error',
  Cancelled: 'default',
};

/**
 * Severity always maps to a real palette colour (never `default`), so callers
 * can index `theme.palette` with it directly.
 */
export const SEVERITY_TONE: Record<Severity, 'info' | 'warning' | 'error'> = {
  Info: 'info',
  Warning: 'warning',
  Error: 'error',
  Critical: 'error',
};

export const LEVEL_TONE: Record<LogLevel, Tone> = {
  DEBUG: 'default',
  INFO: 'info',
  WARN: 'warning',
  ERROR: 'error',
};

/** Compact duration: 840ms, 4.2s, 3m 12s. */
export function formatDuration(ms: number): string {
  if (!ms) return '—';
  if (ms < 1000) return `${Math.round(ms)}ms`;
  if (ms < 60_000) return `${(ms / 1000).toFixed(1)}s`;
  return `${Math.floor(ms / 60_000)}m ${Math.round((ms % 60_000) / 1000)}s`;
}

/** "3m ago" — coarse on purpose; exact times live in the inspector. */
export function relativeTime(iso: string): string {
  const then = new Date(iso).getTime();
  if (Number.isNaN(then)) return iso;
  const seconds = Math.round((Date.now() - then) / 1000);
  if (seconds < 60) return `${Math.max(seconds, 0)}s ago`;
  const minutes = Math.round(seconds / 60);
  if (minutes < 60) return `${minutes}m ago`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `${hours}h ago`;
  return `${Math.round(hours / 24)}d ago`;
}

export function formatClock(iso: string): string {
  const date = new Date(iso);
  return Number.isNaN(date.getTime()) ? iso : date.toLocaleTimeString();
}

export function formatTimestamp(iso: string): string {
  const date = new Date(iso);
  return Number.isNaN(date.getTime()) ? iso : date.toLocaleString();
}
