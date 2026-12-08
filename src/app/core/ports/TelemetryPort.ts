import type { ConsoleLine, FormalProperty, ProofRunStatus } from '../domain/models';

/** Live server-push events consumed over WebSocket. */
export type TelemetryEvent =
  | { readonly type: 'run-status'; readonly payload: ProofRunStatus }
  | { readonly type: 'property-updated'; readonly payload: FormalProperty }
  | { readonly type: 'console-line'; readonly payload: ConsoleLine }
  | {
      readonly type: 'run-finished';
      readonly payload: { readonly conclusive: number };
    };

export type TelemetryListener = (event: TelemetryEvent) => void;

/** Port: streaming proof telemetry (Observer pattern). */
export interface TelemetryPort {
  /** Subscribe; returns the unsubscribe function. */
  subscribe(listener: TelemetryListener): () => void;
  connect(): void;
  disconnect(): void;
  readonly isConnected: boolean;
}
