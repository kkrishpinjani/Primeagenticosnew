import { describe, expect, it, vi, afterEach } from 'vitest';

import {
  LEVEL_TONE,
  SEVERITY_TONE,
  STATUS_TONE,
  formatClock,
  formatDuration,
  formatTimestamp,
  relativeTime,
} from './runtimeMeta';

describe('formatDuration', () => {
  it('shows an em dash for zero rather than "0ms"', () => {
    // A step that never ran is not the same as one that took no time.
    expect(formatDuration(0)).toBe('—');
  });

  it('uses milliseconds below a second', () => {
    expect(formatDuration(840)).toBe('840ms');
  });

  it('switches to seconds with one decimal', () => {
    expect(formatDuration(4200)).toBe('4.2s');
  });

  it('switches to minutes and seconds above a minute', () => {
    expect(formatDuration(192_000)).toBe('3m 12s');
  });

  it('rounds sub-millisecond values instead of printing a fraction', () => {
    // Only an exact 0 is "no duration"; a real sub-ms measurement rounds.
    expect(formatDuration(0.4)).toBe('0ms');
    expect(formatDuration(1.6)).toBe('2ms');
  });
});

describe('relativeTime', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it('reports seconds, minutes, hours and days', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-01-10T12:00:00Z'));

    expect(relativeTime('2026-01-10T11:59:30Z')).toBe('30s ago');
    expect(relativeTime('2026-01-10T11:30:00Z')).toBe('30m ago');
    expect(relativeTime('2026-01-10T09:00:00Z')).toBe('3h ago');
    expect(relativeTime('2026-01-08T12:00:00Z')).toBe('2d ago');
  });

  it('never shows a negative age for a clock-skewed future timestamp', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-01-10T12:00:00Z'));

    expect(relativeTime('2026-01-10T12:00:30Z')).toBe('0s ago');
  });

  it('returns the input unchanged when it is not a date', () => {
    expect(relativeTime('not-a-date')).toBe('not-a-date');
  });
});

describe('timestamp formatting', () => {
  it('passes through unparseable input rather than printing "Invalid Date"', () => {
    expect(formatClock('nonsense')).toBe('nonsense');
    expect(formatTimestamp('nonsense')).toBe('nonsense');
  });
});

describe('tone maps', () => {
  it('covers every runtime status', () => {
    const statuses = [
      'Queued', 'Running', 'Paused', 'Waiting',
      'AwaitingApproval', 'Completed', 'Failed', 'Cancelled',
    ] as const;

    for (const status of statuses) {
      expect(STATUS_TONE[status]).toBeDefined();
    }
  });

  it('maps severities to real palette colours', () => {
    // SEVERITY_TONE is indexed into theme.palette, so 'default' would throw.
    for (const tone of Object.values(SEVERITY_TONE)) {
      expect(['info', 'warning', 'error']).toContain(tone);
    }
  });

  it('covers every log level', () => {
    for (const level of ['DEBUG', 'INFO', 'WARN', 'ERROR'] as const) {
      expect(LEVEL_TONE[level]).toBeDefined();
    }
  });
});
