import { DestroyRef, inject, Injectable, signal } from '@angular/core';
import { injectService, TOKENS } from '@core/di/providers';
import type { RunStatus, Unsubscribe } from '@core/ports';
import { domainError, type DomainError } from '@core/result/Result';

const RUN_POLL_INTERVAL_MS = 2000;

@Injectable({ providedIn: 'root' })
export class RunStateService {
  private readonly port = injectService(TOKENS.Run);
  private readonly statusState = signal<RunStatus | null>(null);
  private readonly errorState = signal<DomainError | null>(null);
  private readonly busyState = signal(false);
  private unsubscribe: Unsubscribe | null = null;
  private pollTimer: ReturnType<typeof setTimeout> | null = null;
  private generation = 0;
  private operation = 0;
  private watchVersion = 0;
  private projectId: string | null = null;
  private statusRevision = 0;
  readonly status = this.statusState.asReadonly();
  readonly error = this.errorState.asReadonly();
  readonly busy = this.busyState.asReadonly();
  constructor() {
    inject(DestroyRef).onDestroy(() => this.disconnect());
  }

  async connect(projectId: string): Promise<void> {
    this.disconnect();
    this.projectId = projectId;
    this.watch(projectId);
    await this.refresh();
  }

  private watch(projectId: string): void {
    const generation = this.generation;
    const version = ++this.watchVersion;
    this.unsubscribe?.();
    this.unsubscribe = this.port.watchLog(projectId, (status) => {
      if (generation === this.generation && version === this.watchVersion) this.receive(status);
    });
  }

  /** The server cleanly closes a run socket on completion, including an idle subscription. */
  private receive(status: RunStatus): void {
    const current = this.statusState();
    if (current?.startedAt && status.startedAt) {
      if (Date.parse(status.startedAt) < Date.parse(current.startedAt)) return;
      // A delayed running frame must not revive a run already known to have finished.
      if (
        current.startedAt === status.startedAt &&
        current.state &&
        current.state !== 'running' &&
        status.state === 'running'
      )
        return;
    }
    this.statusRevision++;
    this.statusState.set(status);
    this.errorState.set(null);
    if (status.state === 'running') this.schedulePoll();
    else this.clearPoll();
  }

  private receiveSnapshot(status: RunStatus, revision: number): void {
    const current = this.statusState();
    const newRun =
      !!status.startedAt &&
      (!current?.startedAt || Date.parse(status.startedAt) > Date.parse(current.startedAt));
    const resolvesRunning =
      current?.state === 'running' &&
      status.state !== null &&
      status.state !== 'running' &&
      status.startedAt === current.startedAt;
    // Preserve newer streamed logs, but accept a new run or its terminal REST snapshot.
    if (revision === this.statusRevision || newRun || resolvesRunning) this.receive(status);
  }

  private clearPoll(): void {
    if (this.pollTimer !== null) clearTimeout(this.pollTimer);
    this.pollTimer = null;
  }

  private schedulePoll(): void {
    if (!this.projectId || this.statusState()?.state !== 'running' || this.pollTimer !== null) return;
    this.pollTimer = setTimeout(() => {
      this.pollTimer = null;
      void this.refresh();
    }, RUN_POLL_INTERVAL_MS);
  }

  /** Matches React's running-only REST refresh, even when the socket misses the final frame. */
  async refresh(): Promise<void> {
    const projectId = this.projectId;
    if (!projectId) return;
    const generation = this.generation;
    const operation = this.operation;
    const revision = this.statusRevision;
    try {
      const result = await this.port.getStatus(projectId);
      if (generation !== this.generation || operation !== this.operation) return;
      if (result.ok) {
        this.receiveSnapshot(result.value, revision);
      } else this.errorState.set(result.error);
    } catch (cause) {
      if (generation === this.generation && operation === this.operation)
        this.errorState.set(
          domainError(
            'TRANSPORT_FAILED',
            cause instanceof Error ? cause.message : 'Could not refresh run status.',
          ),
        );
    } finally {
      if (generation === this.generation && operation === this.operation) this.schedulePoll();
    }
  }

  disconnect(): void {
    this.generation++;
    this.operation++;
    this.watchVersion++;
    this.clearPoll();
    this.unsubscribe?.();
    this.unsubscribe = null;
    this.projectId = null;
    this.statusState.set(null);
    this.errorState.set(null);
    this.busyState.set(false);
  }

  async execute(action: 'start' | 'startTcl' | 'stop'): Promise<void> {
    const projectId = this.projectId;
    if (!projectId || this.busy()) return;
    const generation = this.generation;
    const operation = ++this.operation;
    const revision = this.statusRevision;
    this.clearPoll();
    this.busyState.set(true);
    this.errorState.set(null);
    try {
      const result = await this.port[action](projectId);
      if (generation !== this.generation || operation !== this.operation) return;
      if (result.ok) {
        this.receiveSnapshot(result.value, revision);
        // Each new run needs its own subscription: the previous socket may have closed cleanly.
        if (action !== 'stop') this.watch(projectId);
      } else this.errorState.set(result.error);
    } catch (cause) {
      if (generation === this.generation && operation === this.operation)
        this.errorState.set(
          domainError(
            'TRANSPORT_FAILED',
            cause instanceof Error ? cause.message : 'Could not update the run.',
          ),
        );
    } finally {
      if (generation === this.generation && operation === this.operation) {
        this.busyState.set(false);
        this.schedulePoll();
      }
    }
  }
}
