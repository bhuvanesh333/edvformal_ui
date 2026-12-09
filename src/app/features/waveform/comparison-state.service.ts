import { randomId } from '../../shared/utils/id';
import { computed, DestroyRef, effect, inject, Injectable, signal, untracked } from '@angular/core';
import {
  qualifiedSignalPath,
  type VcdComparisonResult,
  type VcdSession,
  type VcdSignal,
} from '@core/domain/models/vcd';
import type { WaveformComparisonRule } from '@core/domain/models/waveform';
import type { VcdSource } from '@core/ports/VcdEnginePort';
import {
  aggregateComparisonSummaries,
  autoMapSignals,
  comparisonReport,
} from '@core/services/waveform/waveformComparison';
import { WaveformStateService } from './waveform-state.service';

type ComparisonDraft = Omit<WaveformComparisonRule, 'id' | 'enabled'>;

@Injectable({ providedIn: 'root' })
export class ComparisonStateService {
  readonly waveform = inject(WaveformStateService);
  private readonly engine = this.waveform.engine;
  private readonly destroyRef = inject(DestroyRef);
  private referenceVersion = 0;
  private comparisonVersion = 0;
  readonly reference = signal<VcdSession | null>(null);
  readonly referenceSignals = signal<readonly VcdSignal[]>([]);
  readonly referenceName = signal<string | null>(null);
  readonly referenceLoading = signal(false);
  readonly rules = signal<readonly WaveformComparisonRule[]>([]);
  readonly results = signal<Readonly<Partial<Record<string, VcdComparisonResult>>>>({});
  readonly busy = signal(false);
  readonly error = signal('');
  readonly status = signal('');
  readonly resultWindow = signal<{ start: string; end: string } | null>(null);
  readonly rightSignals = computed(() =>
    this.reference() ? this.referenceSignals() : this.waveform.selectedSignals(),
  );
  readonly totals = computed(() =>
    aggregateComparisonSummaries(
      Object.values(this.results()).flatMap((result) => (result ? [result.summary] : [])),
    ),
  );

  constructor() {
    effect(() => {
      this.waveform.session();
      untracked(() => this.invalidate());
    });
  }

  async openReference(source: VcdSource): Promise<void> {
    const version = ++this.referenceVersion;
    const previous = this.reference();
    this.reference.set(null);
    this.referenceSignals.set([]);
    this.referenceName.set(null);
    this.referenceLoading.set(true);
    this.error.set('');
    this.invalidate();
    if (previous) await this.engine.close(previous.sessionId);
    let openedId: number | null = null;
    try {
      const result = await this.engine.open(source);
      if (!result.ok) {
        if (version === this.referenceVersion) this.error.set(result.error.message);
        return;
      }
      openedId = result.value.sessionId;
      if (version !== this.referenceVersion) return;
      const hierarchy = await this.engine.hierarchy(openedId);
      if (version !== this.referenceVersion) return;
      if (!hierarchy.ok) {
        this.error.set(hierarchy.error.message);
        return;
      }
      this.reference.set(result.value);
      this.referenceSignals.set(hierarchy.value);
      this.referenceName.set(source.kind === 'file' ? source.file.name : source.name);
      this.status.set(`Reference loaded: ${hierarchy.value.length} signals.`);
      openedId = null;
    } catch (cause) {
      if (version === this.referenceVersion)
        this.error.set(cause instanceof Error ? cause.message : 'Could not open the reference dump.');
    } finally {
      // The application's DI provider already terminates the worker on teardown.
      if (openedId !== null && !this.destroyRef.destroyed) await this.engine.close(openedId);
      if (version === this.referenceVersion) this.referenceLoading.set(false);
    }
  }

  closeReference(): void {
    this.referenceVersion++;
    const session = this.reference();
    this.reference.set(null);
    this.referenceSignals.set([]);
    this.referenceName.set(null);
    this.referenceLoading.set(false);
    this.rules.update((rules) => rules.filter((rule) => rule.rightSource === 'primary'));
    this.invalidate();
    if (session) void this.engine.close(session.sessionId);
  }

  addRule(draft: ComparisonDraft): boolean {
    if (!draft.leftSignalPath || !draft.rightSignalPath) {
      this.error.set('Pick a signal on both sides.');
      return false;
    }
    if (!Number.isSafeInteger(draft.rightOffset)) {
      this.error.set('The reference offset must be a whole number of ticks.');
      return false;
    }
    if (draft.mask && !/^[01]+$/.test(draft.mask)) {
      this.error.set('A comparison mask must contain only binary digits.');
      return false;
    }
    this.rules.update((rules) => [...rules, { ...draft, id: randomId(), enabled: true }]);
    this.error.set('');
    this.invalidate();
    return true;
  }

  autoMap(options: Pick<ComparisonDraft, 'operation' | 'unknownPolicy' | 'rightOffset'>): void {
    if (!this.reference()) {
      this.error.set('Open a reference dump first.');
      return;
    }
    const pairs = autoMapSignals(this.waveform.selectedSignals(), this.referenceSignals());
    if (!pairs.length) {
      this.error.set('No matching signal pairs found between the two dumps.');
      return;
    }
    const additions = pairs.map(({ left, right }): WaveformComparisonRule => {
      const leftPath = qualifiedSignalPath(left);
      const rightPath = qualifiedSignalPath(right);
      return {
        ...options,
        id: randomId(),
        enabled: true,
        name: `${leftPath} ↔ ${rightPath}`,
        leftSignalPath: leftPath,
        rightSignalPath: rightPath,
        rightSource: 'reference',
        mask: '',
      };
    });
    this.rules.update((rules) => [...rules, ...additions]);
    this.error.set('');
    this.invalidate();
  }

  toggle(id: string): void {
    this.rules.update((rules) =>
      rules.map((rule) => (rule.id === id ? { ...rule, enabled: !rule.enabled } : rule)),
    );
    this.invalidate();
  }
  remove(id: string): void {
    this.rules.update((rules) => rules.filter((rule) => rule.id !== id));
    this.invalidate();
  }
  clear(): void {
    this.rules.set([]);
    this.invalidate();
  }

  async run(): Promise<void> {
    const primary = this.waveform.session();
    const rules = this.rules().filter((rule) => rule.enabled);
    if (!primary || !rules.length || this.busy()) return;
    const version = ++this.comparisonVersion;
    const primaryByPath = new Map(
      this.waveform.signals().map((signal) => [qualifiedSignalPath(signal), signal.id]),
    );
    const referenceByPath = new Map(
      this.referenceSignals().map((signal) => [qualifiedSignalPath(signal), signal.id]),
    );
    const referenceId = this.reference()?.sessionId;
    const start = this.waveform.start().toString();
    const end = this.waveform.end().toString();
    this.busy.set(true);
    this.error.set('');
    this.results.set({});
    this.resultWindow.set(null);
    const results: Record<string, VcdComparisonResult> = {};
    try {
      for (const rule of rules) {
        const leftId = primaryByPath.get(rule.leftSignalPath);
        const rightId = (rule.rightSource === 'reference' ? referenceByPath : primaryByPath).get(
          rule.rightSignalPath,
        );
        const rightSessionId = rule.rightSource === 'reference' ? referenceId : primary.sessionId;
        if (leftId === undefined || rightId === undefined || rightSessionId === undefined)
          throw new Error(`${rule.name}: a mapped signal or reference dump is unavailable.`);
        const result = await this.engine.compare({
          leftSessionId: primary.sessionId,
          leftSignalId: leftId,
          rightSessionId,
          rightSignalId: rightId,
          start,
          end,
          pixelWidth: 2000,
          operation: rule.operation,
          unknownPolicy: rule.unknownPolicy,
          rightOffset: rule.rightOffset,
          ...(rule.mask ? { mask: rule.mask } : {}),
        });
        if (version !== this.comparisonVersion || this.waveform.session()?.sessionId !== primary.sessionId)
          return;
        if (!result.ok) throw new Error(`${rule.name}: ${result.error.message}`);
        results[rule.id] = result.value;
      }
      this.results.set(results);
      this.resultWindow.set({ start, end });
      this.status.set(`Compared ${rules.length} pairs in window ${start}–${end} ticks.`);
    } catch (cause) {
      if (version === this.comparisonVersion)
        this.error.set(cause instanceof Error ? cause.message : 'Comparison failed.');
    } finally {
      if (version === this.comparisonVersion) this.busy.set(false);
    }
  }

  exportReport(): void {
    const text = comparisonReport(
      this.waveform.sourceName() || 'primary',
      this.referenceName(),
      this.rules(),
      Object.fromEntries(
        Object.entries(this.results()).flatMap(([id, result]) => (result ? [[id, result.summary]] : [])),
      ),
      new Date().toISOString(),
    );
    const url = URL.createObjectURL(new Blob([text], { type: 'application/json' }));
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = 'waveform_comparison_report.json';
    anchor.click();
    URL.revokeObjectURL(url);
  }

  private invalidate(): void {
    this.comparisonVersion++;
    this.busy.set(false);
    this.results.set({});
    this.resultWindow.set(null);
    this.status.set('');
  }
}
