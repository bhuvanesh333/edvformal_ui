import { DestroyRef, inject, Injectable, signal } from '@angular/core';
import { injectService, TOKENS } from '@core/di/providers';
import type { RunStatus, Unsubscribe } from '@core/ports';
import type { DomainError } from '@core/result/Result';

@Injectable({ providedIn: 'root' })
export class RunStateService {
  private readonly port = injectService(TOKENS.Run);
  private readonly statusState = signal<RunStatus | null>(null);
  private readonly errorState = signal<DomainError | null>(null);
  private readonly busyState = signal(false);
  private unsubscribe: Unsubscribe | null = null;
  private generation = 0;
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
    const generation = this.generation;
    const revision = this.statusRevision;
    this.unsubscribe = this.port.watchLog(projectId, (status) => {
      if (generation === this.generation) {
        this.statusRevision++;
        this.statusState.set(status);
      }
    });
    const result = await this.port.getStatus(projectId);
    if (generation !== this.generation) return;
    if (result.ok && revision === this.statusRevision) this.statusState.set(result.value);
    else if (!result.ok) this.errorState.set(result.error);
  }
  disconnect(): void {
    this.generation++;
    this.unsubscribe?.();
    this.unsubscribe = null;
    this.projectId = null;
    this.statusState.set(null);
    this.errorState.set(null);
    this.busyState.set(false);
  }
  async execute(action: 'start' | 'startTcl' | 'stop'): Promise<void> {
    if (!this.projectId || this.busy()) return;
    const generation = this.generation;
    const revision = this.statusRevision;
    this.busyState.set(true);
    this.errorState.set(null);
    try {
      const result = await this.port[action](this.projectId);
      if (generation !== this.generation) return;
      if (result.ok && revision === this.statusRevision) this.statusState.set(result.value);
      else if (!result.ok) this.errorState.set(result.error);
    } finally {
      if (generation === this.generation) this.busyState.set(false);
    }
  }
}
