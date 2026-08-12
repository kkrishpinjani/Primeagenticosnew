import { describe, expect, it } from 'vitest';

import { TERMINAL_STATUSES, isTerminal, type RuntimeStatus } from './runtime';

describe('isTerminal', () => {
  it('treats finished states as terminal', () => {
    expect(isTerminal('Completed')).toBe(true);
    expect(isTerminal('Failed')).toBe(true);
    expect(isTerminal('Cancelled')).toBe(true);
  });

  it('treats in-flight and parked states as non-terminal', () => {
    // These drive whether Cancel/Retry are offered, so a wrong answer here
    // shows an operator the wrong controls.
    expect(isTerminal('Running')).toBe(false);
    expect(isTerminal('Paused')).toBe(false);
    expect(isTerminal('AwaitingApproval')).toBe(false);
    expect(isTerminal('Queued')).toBe(false);
    expect(isTerminal('Waiting')).toBe(false);
  });

  it('partitions every status exactly once', () => {
    const all: RuntimeStatus[] = [
      'Queued', 'Running', 'Paused', 'Waiting',
      'AwaitingApproval', 'Completed', 'Failed', 'Cancelled',
    ];
    const terminal = all.filter(isTerminal);
    const open = all.filter((s) => !isTerminal(s));

    expect(terminal).toHaveLength(TERMINAL_STATUSES.length);
    expect(terminal.length + open.length).toBe(all.length);
  });
});
