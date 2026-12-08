import type { WorkspaceFileChange, WorkspaceWatchEvent } from '@core/domain/models';

/**
 * Wire format of the edvformal_server file-watch channel.
 *
 * Kept separate from the domain `WorkspaceWatchEvent` so the server's envelope can
 * evolve without touching anything above this file (Adapter pattern), and so an
 * unknown message from a newer server is ignored rather than crashing the tree.
 */
export type FileWatchMessageType = 'ready' | 'changes' | 'resync_required' | 'error' | 'pong';

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null;

const toChange = (value: unknown): WorkspaceFileChange | null => {
  if (!isRecord(value)) return null;
  const { kind, path, is_directory: isDirectory } = value;
  if (kind !== 'created' && kind !== 'modified' && kind !== 'deleted') return null;
  if (typeof path !== 'string') return null;
  return { kind, path, isDirectory: isDirectory === true };
};

/**
 * Translate one server frame into a domain event.
 * Returns `null` for unknown or malformed frames, and for `pong` (a keepalive
 * with nothing for the UI to do).
 */
export function toWatchEvent(raw: string): WorkspaceWatchEvent | null {
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return null;
  }
  if (!isRecord(parsed) || typeof parsed.type !== 'string') return null;

  switch (parsed.type) {
    case 'ready':
      return {
        type: 'ready',
        path: typeof parsed.path === 'string' ? parsed.path : '',
        degraded: parsed.degraded === true,
      };

    case 'changes': {
      if (!Array.isArray(parsed.changes)) return null;
      const changes = parsed.changes.map(toChange).filter((c): c is WorkspaceFileChange => c !== null);
      return {
        type: 'changes',
        seq: typeof parsed.seq === 'number' ? parsed.seq : 0,
        changes,
      };
    }

    case 'resync_required':
      return {
        type: 'resync',
        seq: typeof parsed.seq === 'number' ? parsed.seq : 0,
        reason: typeof parsed.reason === 'string' ? parsed.reason : 'overflow',
      };

    case 'error':
      return {
        type: 'error',
        code: typeof parsed.code === 'string' ? parsed.code : 'unknown',
        message: typeof parsed.message === 'string' ? parsed.message : 'Watch failed',
      };

    default:
      return null;
  }
}

/** Application-level keepalive; the server replies with `pong`. */
export const PING_FRAME = JSON.stringify({ type: 'ping' });
