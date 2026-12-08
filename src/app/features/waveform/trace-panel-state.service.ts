import { inject, Injectable, signal } from '@angular/core';
import { WaveformStateService } from './waveform-state.service';
export interface TraceTarget {
  readonly projectId: string;
  readonly path: string;
  readonly name: string;
  readonly topModule: string;
  readonly signals?: readonly string[];
}
@Injectable({ providedIn: 'root' })
export class TracePanelStateService {
  private readonly waveform = inject(WaveformStateService);
  readonly target = signal<TraceTarget | null>(null);
  readonly mode = signal<'closed' | 'docked' | 'minimized' | 'fullscreen'>('closed');
  async open(target: TraceTarget): Promise<void> {
    const previous = this.target();
    const reusable =
      this.mode() !== 'closed' &&
      previous?.projectId === target.projectId &&
      previous.path === target.path &&
      previous.name === target.name &&
      previous.topModule === target.topModule &&
      JSON.stringify(previous.signals ?? []) === JSON.stringify(target.signals ?? []) &&
      (this.waveform.sourceContext()?.projectId === target.projectId || this.waveform.loading()) &&
      Boolean(this.waveform.session() || this.waveform.loading());
    this.target.set(target);
    this.mode.set('docked');
    if (!reusable)
      await this.waveform.openProjectTrace(
        target.projectId,
        target.path,
        target.name,
        target.signals ?? [],
        target.topModule,
      );
  }
  close(): void {
    this.mode.set('closed');
    this.target.set(null);
    this.waveform.close();
  }
  minimize(): void {
    if (this.mode() !== 'closed') this.mode.set('minimized');
  }
}
