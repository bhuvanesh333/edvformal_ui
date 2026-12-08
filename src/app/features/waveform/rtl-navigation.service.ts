import { computed, effect, inject, Injectable, signal, untracked } from '@angular/core';
import { injectService, TOKENS } from '@core/di/providers';
import type { RtlLogic } from '@core/domain/models/schematic';
import type { WaveformTrack } from '@core/domain/models/waveform';
import { busBaseName } from '@core/services/waveform/signalValues';
import { WorkspaceStateService } from '@features/workspace/workspace-state.service';
import {
  findRtlOccurrences,
  resolveScopeCells,
  type RtlOccurrence,
  type RtlOccurrences,
} from './rtlSourceResolution';
import { WaveformStateService } from './waveform-state.service';

export interface RtlOccurrencesState extends RtlOccurrences {
  readonly signalName: string;
}
@Injectable({ providedIn: 'root' })
export class RtlNavigationService {
  private readonly waveform = inject(WaveformStateService);
  private readonly workspace = inject(WorkspaceStateService);
  private readonly port = injectService(TOKENS.RtlSchematic);
  private contextVersion = 0;
  private lookupVersion = 0;
  private top: RtlLogic | null = null;
  readonly loading = signal(false);
  readonly error = signal('');
  readonly occurrences = signal<RtlOccurrencesState | null>(null);
  readonly available = computed(() =>
    Boolean(
      this.waveform.sourceContext()?.projectId &&
      this.waveform.sourceContext()?.topModule &&
      this.waveform.session(),
    ),
  );
  constructor() {
    effect(() => {
      const context = this.waveform.sourceContext();
      untracked(() => {
        this.contextVersion++;
        this.lookupVersion++;
        this.top = null;
        this.occurrences.set(null);
        this.loading.set(false);
        this.error.set('');
        if (context?.projectId && context.topModule) void this.loadTop();
      });
    });
  }
  private async loadTop(): Promise<RtlLogic | null> {
    const context = this.waveform.sourceContext();
    if (!context?.projectId || !context.topModule) return null;
    const version = this.contextVersion;
    this.loading.set(true);
    try {
      const result = await this.port.logic({ projectId: context.projectId, module: context.topModule });
      if (version !== this.contextVersion) return null;
      if (!result.ok) {
        this.error.set(result.error.message);
        return null;
      }
      this.top = result.value;
      return result.value;
    } catch (cause) {
      if (version === this.contextVersion)
        this.error.set(cause instanceof Error ? cause.message : 'Could not load RTL logic.');
      return null;
    } finally {
      if (version === this.contextVersion) this.loading.set(false);
    }
  }
  async lookup(track: WaveformTrack): Promise<void> {
    const context = this.waveform.sourceContext();
    if (!context?.projectId || !context.topModule) return;
    const version = ++this.lookupVersion;
    const contextVersion = this.contextVersion;
    this.error.set('');
    let top = this.top;
    if (!top) {
      top = await this.loadTop();
      if (!top) return;
    }
    this.loading.set(true);
    try {
      const resolution = await resolveScopeCells(
        this.port,
        context.projectId,
        context.topModule,
        top.cells,
        track.signal.scope,
      );
      if (version !== this.lookupVersion || contextVersion !== this.contextVersion) return;
      const name =
        track.bit === null && track.signal.width === 1 ? track.signal.name : busBaseName(track.signal.name);
      const occurrences = findRtlOccurrences(resolution.cells, name);
      if (!occurrences.drivers.length && !occurrences.loads.length) {
        this.error.set(`No RTL driver or load was found for "${name}" in ${resolution.module}.`);
        return;
      }
      this.occurrences.set({ signalName: name, ...occurrences });
    } catch (cause) {
      if (version === this.lookupVersion)
        this.error.set(cause instanceof Error ? cause.message : 'Could not find RTL source.');
    } finally {
      if (version === this.lookupVersion) this.loading.set(false);
    }
  }
  reveal(occurrence: RtlOccurrence): void {
    const context = this.waveform.sourceContext();
    if (!context) return;
    const opener = window.opener as Window | null;
    if (!opener && this.workspace.project()?.id !== context.projectId) {
      this.error.set('Open this trace from its project window to reveal RTL source.');
      return;
    }
    const target = opener ?? window;
    target.postMessage(
      {
        type: 'edvformal:go-to-rtl-source',
        projectId: context.projectId,
        path: occurrence.source.path,
        line: occurrence.source.line,
        column: occurrence.source.column ?? 1,
      },
      window.location.origin,
    );
    this.occurrences.set(null);
    opener?.focus();
  }
}
