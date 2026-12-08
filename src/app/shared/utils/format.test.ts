import { describe, expect, it } from 'vitest';
import {
  formatBound,
  formatBytes,
  formatCount,
  formatDateTime,
  formatElapsed,
  formatLogTimestamp,
  formatPercent,
  formatProofTime,
  formatRelativeTime,
} from './format';

describe('formatElapsed', () => {
  it('renders hh:mm:ss', () => {
    expect(formatElapsed(252)).toBe('00:04:12');
    expect(formatElapsed(0)).toBe('00:00:00');
    expect(formatElapsed(3661)).toBe('01:01:01');
  });

  it('clamps negatives to zero', () => {
    expect(formatElapsed(-5)).toBe('00:00:00');
  });

  it('truncates fractional seconds', () => {
    expect(formatElapsed(61.9)).toBe('00:01:01');
  });
});

describe('formatProofTime', () => {
  it('renders completed times with two decimals', () => {
    expect(formatProofTime(0.42, false)).toBe('0.42');
  });

  it('prefixes running times with @ and one decimal', () => {
    expect(formatProofTime(12.4, true)).toBe('@12.4');
  });

  it('renders an unstarted property as --', () => {
    expect(formatProofTime(0, false)).toBe('--');
  });

  it('still renders a running property at zero seconds', () => {
    expect(formatProofTime(0, true)).toBe('@0.0');
  });
});

describe('formatBytes', () => {
  it('renders bytes without decimals', () => {
    expect(formatBytes(512)).toBe('512 B');
  });

  it('scales to larger units with one decimal', () => {
    expect(formatBytes(2_576_980_378)).toBe('2.4 GB');
    expect(formatBytes(1024)).toBe('1.0 KB');
  });

  it('handles zero and negatives', () => {
    expect(formatBytes(0)).toBe('0 B');
    expect(formatBytes(-1)).toBe('0 B');
  });
});

describe('formatBound', () => {
  it('renders null as --', () => {
    expect(formatBound(null)).toBe('--');
  });

  it('renders zero as zero, not as absent', () => {
    expect(formatBound(0)).toBe('0');
  });

  it('renders a numeric bound', () => {
    expect(formatBound(32)).toBe('32');
  });
});

describe('formatPercent / formatCount', () => {
  it('formats fractions as percentages', () => {
    expect(formatPercent(0.76)).toBe('76%');
    expect(formatPercent(0.7654, 1)).toBe('76.5%');
  });

  it('groups large counts', () => {
    expect(formatCount(1234)).toBe('1,234');
  });
});

describe('formatRelativeTime', () => {
  const now = new Date('2026-09-08T20:00:00.000Z');

  it('renders sub-minute as just now', () => {
    expect(formatRelativeTime('2026-09-08T19:59:40.000Z', now)).toBe('just now');
  });

  it('renders minutes and hours', () => {
    expect(formatRelativeTime('2026-09-08T19:30:00.000Z', now)).toBe('30m ago');
    expect(formatRelativeTime('2026-09-08T18:00:00.000Z', now)).toBe('2h ago');
  });

  it('renders one day as yesterday', () => {
    expect(formatRelativeTime('2026-09-07T20:00:00.000Z', now)).toBe('yesterday');
  });

  it('renders multiple days', () => {
    expect(formatRelativeTime('2026-09-05T20:00:00.000Z', now)).toBe('3 days ago');
  });

  it('degrades gracefully on an unparseable timestamp', () => {
    expect(formatRelativeTime('not-a-date', now)).toBe('unknown');
  });
});

describe('formatDateTime', () => {
  it('renders the year, a short month name and a time', () => {
    // Not asserting the exact string: `toLocaleString` renders in the
    // system's local timezone, which the test runner's environment doesn't
    // fix — only the pieces that are timezone-independent are checked.
    const rendered = formatDateTime('2026-09-09T18:18:00.000Z');
    expect(rendered).toContain('2026');
    expect(rendered).toMatch(/Sep/);
    expect(rendered).toMatch(/\d{1,2}:\d{2}/);
  });

  it('degrades gracefully on an unparseable timestamp', () => {
    expect(formatDateTime('not-a-date')).toBe('unknown');
  });
});

describe('formatLogTimestamp', () => {
  it('renders the year, a short month name and a time down to the second', () => {
    // Not asserting the exact string: `toLocaleString` renders in the
    // system's local timezone, which the test runner's environment doesn't
    // fix — only the pieces that are timezone-independent are checked.
    const rendered = formatLogTimestamp(new Date('2026-09-09T18:18:07.000Z'));
    expect(rendered).toContain('2026');
    expect(rendered).toMatch(/Sep/);
    expect(rendered).toMatch(/\d{1,2}:\d{2}:\d{2}/);
  });
});
