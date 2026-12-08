import type { RunStatus } from '@core/ports';

/** Server payload uses snake_case; the domain model does not. */
export interface ServerRunStatus {
  readonly state: 'running' | 'completed' | 'failed' | 'stopped' | null;
  readonly command: string | null;
  readonly started_at: string | null;
  readonly finished_at: string | null;
  readonly exit_code: number | null;
  readonly log_tail: readonly string[];
}

export const toRunStatus = (status: ServerRunStatus): RunStatus => ({
  state: status.state,
  ...(status.command === null ? {} : { command: status.command }),
  ...(status.started_at === null ? {} : { startedAt: status.started_at }),
  ...(status.finished_at === null ? {} : { finishedAt: status.finished_at }),
  ...(status.exit_code === null ? {} : { exitCode: status.exit_code }),
  logTail: status.log_tail,
});

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null;

/**
 * Parse one `/run/watch` frame. The server sends a full `RunStatusRead`
 * snapshot on every change — no deltas to reconcile, unlike the file watch —
 * so this either returns a usable status or `null` for a malformed frame.
 */
export function toRunStatusFromFrame(raw: string): RunStatus | null {
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return null;
  }
  if (!isRecord(parsed) || !('log_tail' in parsed)) return null;
  return toRunStatus(parsed as unknown as ServerRunStatus);
}
