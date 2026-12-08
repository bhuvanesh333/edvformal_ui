import type { ProofRunStatus } from '@core/domain/models';
import type { TelemetryListener, TelemetryPort } from '@core/ports';
import { SEED_RUN_STATUS } from './seed';

const TICK_MS = 1000;

/**
 * Drives the live status bar without a server.
 *
 * Advances the elapsed clock and nudges the progress breakdown so the running
 * indicators behave like the real telemetry feed. Implements the same
 * `TelemetryPort` as the WebSocket adapter, so the shell cannot tell them apart.
 */
export class MockTelemetryAdapter implements TelemetryPort {
  private readonly listeners = new Set<TelemetryListener>();
  private timer: ReturnType<typeof setInterval> | null = null;
  private status: ProofRunStatus = SEED_RUN_STATUS;

  get isConnected(): boolean {
    return this.timer !== null;
  }

  subscribe(listener: TelemetryListener): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  connect(): void {
    if (this.timer !== null) return;

    this.timer = setInterval(() => {
      if (!this.status.isRunning) return;

      const elapsedSeconds = this.status.elapsedSeconds + 1;
      // Creep toward full coverage without ever exceeding the property count.
      const proven = Math.min(0.72, this.status.progress.proven + 0.0006);
      const running = Math.max(0.02, this.status.progress.running - 0.0004);
      const conclusive = Math.min(
        this.status.propertyCount,
        Math.round((proven + this.status.progress.undetermined) * this.status.propertyCount),
      );

      this.status = {
        ...this.status,
        elapsedSeconds,
        conclusive,
        progress: { ...this.status.progress, proven, running },
      };

      this.emit({ type: 'run-status', payload: this.status });
    }, TICK_MS);
  }

  disconnect(): void {
    if (this.timer !== null) {
      clearInterval(this.timer);
      this.timer = null;
    }
    this.listeners.clear();
  }

  private emit(event: Parameters<TelemetryListener>[0]): void {
    for (const listener of this.listeners) listener(event);
  }
}
