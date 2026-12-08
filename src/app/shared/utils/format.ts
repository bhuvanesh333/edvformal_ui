/** `252` → `00:04:12`. */
export const formatElapsed = (totalSeconds: number): string => {
  const safe = Math.max(0, Math.floor(totalSeconds));
  const hours = Math.floor(safe / 3600);
  const minutes = Math.floor((safe % 3600) / 60);
  const seconds = safe % 60;

  return [hours, minutes, seconds].map((part) => String(part).padStart(2, '0')).join(':');
};

/** Proof durations read as seconds with two decimals; running ones get an `@`. */
export const formatProofTime = (seconds: number, isRunning: boolean): string => {
  if (seconds === 0 && !isRunning) return '--';
  return `${isRunning ? '@' : ''}${seconds.toFixed(isRunning ? 1 : 2)}`;
};

export const formatBytes = (bytes: number): string => {
  if (bytes <= 0) return '0 B';

  const units = ['B', 'KB', 'MB', 'GB', 'TB'];
  const exponent = Math.min(units.length - 1, Math.floor(Math.log(bytes) / Math.log(1024)));
  const value = bytes / 1024 ** exponent;

  return `${value.toFixed(exponent === 0 ? 0 : 1)} ${units[exponent]}`;
};

export const formatPercent = (value: number, fractionDigits = 0): string =>
  `${(value * 100).toFixed(fractionDigits)}%`;

export const formatCount = (value: number): string => value.toLocaleString('en-US');

/** `null` bounds render as `--`, matching the reference table. */
export const formatBound = (bound: number | null): string => (bound === null ? '--' : String(bound));

/** ISO timestamp → coarse relative label used by the launcher's recent list. */
export const formatRelativeTime = (iso: string, now: Date = new Date()): string => {
  const then = new Date(iso).getTime();
  if (Number.isNaN(then)) return 'unknown';

  const minutes = Math.round((now.getTime() - then) / 60_000);
  if (minutes < 1) return 'just now';
  if (minutes < 60) return `${minutes}m ago`;

  const hours = Math.round(minutes / 60);
  if (hours < 24) return `${hours}h ago`;

  const days = Math.round(hours / 24);
  if (days === 1) return 'yesterday';
  return `${days} days ago`;
};

/** ISO timestamp → absolute local date and time, e.g. `Sep 9, 2026, 6:18 PM` —
 * the project picker's cards, where several drafts can share a relative age
 * ("a few days ago" for all of them) but not an exact one. */
/** Absolute local date and time down to the second, e.g. `Sep 15, 2026, 6:54:06 PM`
 * — a per-line log timestamp needs second precision; `formatDateTime` below
 * doesn't, since project-card ages are never compared that finely. */
export const formatLogTimestamp = (date: Date): string =>
  date.toLocaleString('en-US', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
    second: '2-digit',
  });

export const formatDateTime = (iso: string): string => {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return 'unknown';

  return date.toLocaleString('en-US', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  });
};
