import type { ConsoleLine, FormalProperty, ProofRunStatus } from '@core/domain/models';
import type { TelemetryEvent } from '@core/ports';

/**
 * Wire format for the edvformal_server telemetry channel.
 *
 * Deliberately separate from the domain `TelemetryEvent`: the server is free to
 * evolve its envelope, and `toTelemetryEvent` is the single place that has to
 * change (Adapter pattern).
 */
export interface ServerEnvelope {
  readonly v: 1;
  readonly channel: 'proof';
  readonly kind: ServerMessageKind;
  readonly ts: string;
  readonly data: unknown;
}

export type ServerMessageKind = 'run.status' | 'property.updated' | 'console.line' | 'run.finished';

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null;

/** Structural guard for the outer envelope. Rejects anything unexpected. */
export const isServerEnvelope = (value: unknown): value is ServerEnvelope =>
  isRecord(value) &&
  value.v === 1 &&
  value.channel === 'proof' &&
  typeof value.kind === 'string' &&
  'data' in value;

/**
 * Translate a server envelope into a domain telemetry event.
 * Returns `null` for unknown kinds so a newer server cannot crash an older UI.
 */
export function toTelemetryEvent(envelope: ServerEnvelope): TelemetryEvent | null {
  switch (envelope.kind) {
    case 'run.status':
      return { type: 'run-status', payload: envelope.data as ProofRunStatus };
    case 'property.updated':
      return {
        type: 'property-updated',
        payload: envelope.data as FormalProperty,
      };
    case 'console.line':
      return { type: 'console-line', payload: envelope.data as ConsoleLine };
    case 'run.finished':
      return {
        type: 'run-finished',
        payload: envelope.data as { conclusive: number },
      };
    default:
      return null;
  }
}

export const parseServerMessage = (raw: string): TelemetryEvent | null => {
  try {
    const parsed: unknown = JSON.parse(raw);
    return isServerEnvelope(parsed) ? toTelemetryEvent(parsed) : null;
  } catch {
    return null;
  }
};
