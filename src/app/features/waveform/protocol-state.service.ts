import { computed, effect, inject, Injectable, signal, untracked } from '@angular/core';
import {
  defaultParameterValues,
  defaultSignalBindings,
  sameSchemaIdentity,
  type ActiveLevel,
  type ProtocolAnalysisResult,
  type ProtocolIssue,
  type ProtocolMappingFile,
  type ProtocolParameterValue,
  type ProtocolSchema,
  type ProtocolSchemaIdentity,
  type ProtocolSignalBinding,
} from '@core/domain/models/protocol';
import { qualifiedSignalPath } from '@core/domain/models/vcd';
import { BUILT_IN_PROTOCOLS } from '@core/services/protocol/builtInProtocols';
import { analyzeProtocolMapping } from '@core/services/protocol/protocolAnalysis';
import { autoMapProtocolSignals } from '@core/services/protocol/protocolAutoMap';
import { mappedSignalIds, resolveProtocolMapping } from '@core/services/protocol/protocolMappingFile';
import {
  parseProtocolSchema,
  validateProtocolMapping,
  validateProtocolSchema,
} from '@core/services/protocol/protocolSchema';
import {
  clearProtocolMapping,
  loadProtocolLibrary,
  loadProtocolMapping,
  removeProtocolSchema,
  saveProtocolMapping,
  upsertProtocolSchema,
} from '@infra/storage/protocolLibrary';
import { WaveformStateService } from './waveform-state.service';

type ValueScope = 'parameters' | 'timing';
export type ProtocolStep = 'protocol' | 'configure' | 'map';

@Injectable({ providedIn: 'root' })
export class ProtocolStateService {
  readonly waveform = inject(WaveformStateService);
  readonly library = signal<readonly ProtocolSchema[]>(loadProtocolLibrary());
  readonly imported = signal<readonly ProtocolSchema[]>([]);
  readonly schema = signal<ProtocolSchema | null>(null);
  readonly bindings = signal<Record<string, ProtocolSignalBinding>>({});
  readonly parameters = signal<Record<string, ProtocolParameterValue>>({});
  readonly timing = signal<Record<string, ProtocolParameterValue>>({});
  readonly issues = signal<readonly ProtocolIssue[]>([]);
  readonly validated = signal(false);
  readonly mapping = signal<ProtocolMappingFile | null>(null);
  readonly workspaceOpen = signal(false);
  readonly step = signal<ProtocolStep>('protocol');
  readonly status = signal('');
  readonly importErrors = signal<readonly string[]>([]);
  readonly importWarnings = signal<readonly string[]>([]);
  readonly analysis = signal<ProtocolAnalysisResult | null>(null);
  readonly analysisBusy = signal(false);
  private analysisVersion = 0;
  readonly signalsById = computed(
    () => new Map(this.waveform.signals().map((signal) => [signal.id, signal])),
  );
  readonly errors = computed(() => this.issues().filter((issue) => issue.severity === 'error'));
  readonly warnings = computed(() => this.issues().filter((issue) => issue.severity === 'warning'));
  readonly canSave = computed(() =>
    Boolean(this.waveform.session() && this.schema() && this.validated() && !this.errors().length),
  );
  readonly mappingValid = computed(() => {
    const mapping = this.mapping();
    return Boolean(
      mapping &&
      !validateProtocolMapping(
        mapping.protocol,
        mapping.signals,
        mapping.parameters,
        mapping.timing,
        this.signalsById(),
      ).some((issue) => issue.severity === 'error'),
    );
  });
  readonly choices = computed(() => {
    const schemas = new Map<
      string,
      { schema: ProtocolSchema; origin: 'built-in' | 'library' | 'imported' }
    >();
    for (const [items, origin] of [
      [BUILT_IN_PROTOCOLS, 'built-in'],
      [this.library(), 'library'],
      [this.imported(), 'imported'],
    ] as const)
      for (const schema of items)
        schemas.set(JSON.stringify([schema.name, schema.version]), { schema, origin });
    return [...schemas.values()];
  });
  constructor() {
    effect(() => {
      const session = this.waveform.session();
      const source = this.waveform.sourceName();
      const signals = this.waveform.signals();
      untracked(() => {
        this.invalidateAnalysis();
        this.validated.set(false);
        this.issues.set([]);
        this.workspaceOpen.set(false);
        const schema = this.schema();
        this.bindings.set(schema ? defaultSignalBindings(schema.signals) : {});
        const restored =
          session && source ? resolveProtocolMapping(loadProtocolMapping(source), signals) : null;
        this.mapping.set(restored);
        this.status.set(restored ? `${restored.protocol.name} mapping restored for this dump.` : '');
      });
    });
  }
  open(): void {
    this.importErrors.set([]);
    this.importWarnings.set([]);
    const mapping = this.mapping();
    if (mapping) {
      this.adopt(mapping.protocol, mapping);
      this.step.set('map');
    } else if (!this.schema()) this.step.set('protocol');
    this.workspaceOpen.set(true);
  }
  select(schema: ProtocolSchema): void {
    this.adopt(schema, null);
    this.step.set('configure');
    this.status.set(`${schema.name} ${schema.version} selected.`);
  }
  changeStep(step: ProtocolStep): void {
    if (step === 'protocol' || this.schema()) this.step.set(step);
  }
  private adopt(schema: ProtocolSchema, mapping: ProtocolMappingFile | null): void {
    this.schema.set(structuredClone(schema));
    this.bindings.set({
      ...defaultSignalBindings(schema.signals),
      ...structuredClone(mapping?.signals ?? {}),
    });
    this.parameters.set({ ...defaultParameterValues(schema.parameters), ...(mapping?.parameters ?? {}) });
    this.timing.set({ ...defaultParameterValues(schema.timing), ...(mapping?.timing ?? {}) });
    this.validated.set(false);
    this.issues.set([]);
  }
  private invalidateDraft(): void {
    this.validated.set(false);
    this.issues.set([]);
    this.status.set('Mapping changed — validate again before saving.');
  }
  private invalidateAnalysis(): void {
    this.analysisVersion++;
    this.analysis.set(null);
    this.analysisBusy.set(false);
  }
  value(scope: ValueScope, key: string, value: ProtocolParameterValue): void {
    const specs = this.schema()?.[scope] ?? [];
    if (!specs.some((spec) => spec.key === key)) return;
    (scope === 'parameters' ? this.parameters : this.timing).update((current) => ({
      ...current,
      [key]: value,
    }));
    this.invalidateDraft();
  }
  binding(key: string): ProtocolSignalBinding {
    return this.bindings()[key] ?? { signalId: null, path: '', activeLevel: 'high' };
  }
  bind(key: string, id: number | null): void {
    const spec = this.schema()?.signals.find((signal) => signal.key === key);
    if (!spec) return;
    const signal = id === null ? undefined : this.signalsById().get(id);
    const current = this.binding(key);
    this.bindings.update((bindings) => ({
      ...bindings,
      [key]: {
        ...current,
        signalId: signal?.id ?? null,
        path: signal ? qualifiedSignalPath(signal) : '',
        ...(signal && typeof spec.width !== 'number' ? { width: signal.width } : {}),
      },
    }));
    this.invalidateDraft();
  }
  polarity(key: string, activeLevel: ActiveLevel): void {
    const spec = this.schema()?.signals.find((signal) => signal.key === key);
    if (!spec || spec.polarityConfigurable === false) return;
    this.bindings.update((bindings) => ({ ...bindings, [key]: { ...this.binding(key), activeLevel } }));
    this.invalidateDraft();
  }
  width(key: string, width: number): void {
    if (!Number.isFinite(width)) return;
    const spec = this.schema()?.signals.find((signal) => signal.key === key);
    if (!spec || typeof spec.width === 'number') return;
    this.bindings.update((bindings) => ({ ...bindings, [key]: { ...this.binding(key), width } }));
    this.invalidateDraft();
  }
  autoMap(): void {
    const schema = this.schema();
    if (!schema) return;
    const result = autoMapProtocolSignals(schema, this.waveform.signals(), this.bindings());
    this.bindings.set(result.bindings);
    this.invalidateDraft();
    this.status.set(
      `Matched ${result.matched} signals by name.${result.ambiguous ? ` ${result.ambiguous} ambiguous roles need manual mapping.` : ''}`,
    );
  }
  clearBindings(): void {
    const schema = this.schema();
    if (!schema) return;
    this.bindings.set(defaultSignalBindings(schema.signals));
    this.invalidateDraft();
  }
  validate(): boolean {
    const schema = this.schema();
    if (!schema) return false;
    const issues = validateProtocolMapping(
      schema,
      this.bindings(),
      this.parameters(),
      this.timing(),
      this.signalsById(),
    );
    this.issues.set(issues);
    this.validated.set(true);
    this.status.set(
      this.errors().length
        ? `${this.errors().length} problems to fix before saving.`
        : this.warnings().length
          ? `Mapping is valid, with ${this.warnings().length} warnings.`
          : 'Mapping is valid.',
    );
    return !this.errors().length;
  }
  save(): boolean {
    if (!this.canSave()) return false;
    const schema = this.schema()!;
    const mapping: ProtocolMappingFile = {
      kind: 'edva-protocol-mapping',
      version: 1,
      savedAt: new Date().toISOString(),
      sourceKey: this.waveform.sourceName(),
      protocol: structuredClone(schema),
      parameters: { ...this.parameters() },
      timing: { ...this.timing() },
      signals: structuredClone(this.bindings()),
    };
    this.mapping.set(mapping);
    saveProtocolMapping(mapping.sourceKey, mapping);
    this.invalidateAnalysis();
    this.workspaceOpen.set(false);
    this.status.set(`${schema.name} mapping saved for this dump.`);
    return true;
  }
  discard(): void {
    clearProtocolMapping(this.waveform.sourceName());
    this.mapping.set(null);
    this.invalidateAnalysis();
    this.status.set('Protocol mapping removed for this dump.');
  }
  importSchema(text: string): boolean {
    const result = parseProtocolSchema(text);
    if (!result.ok) {
      this.importErrors.set(result.errors);
      this.importWarnings.set([]);
      return false;
    }
    this.addSchema(result.schema, result.warnings);
    return true;
  }
  addSchema(schema: ProtocolSchema, warnings: readonly string[] = []): void {
    const parsed = validateProtocolSchema(schema);
    if (!parsed.ok) {
      this.importErrors.set(parsed.errors);
      return;
    }
    this.imported.update((items) => [
      ...items.filter((item) => !sameSchemaIdentity(item, schema)),
      parsed.schema,
    ]);
    this.importErrors.set([]);
    this.importWarnings.set([...new Set([...warnings, ...parsed.warnings])]);
    this.select(parsed.schema);
  }
  persistSchema(schema: ProtocolSchema): void {
    this.library.set(upsertProtocolSchema(schema));
    this.status.set(`${schema.name} ${schema.version} saved to the library.`);
  }
  removeSchema(identity: ProtocolSchemaIdentity): void {
    this.library.set(removeProtocolSchema(identity));
    this.imported.update((items) => items.filter((item) => !sameSchemaIdentity(item, identity)));
  }
  exportSchema(schema: ProtocolSchema): void {
    const url = URL.createObjectURL(
      new Blob([JSON.stringify(schema, null, 2)], { type: 'application/json' }),
    );
    const link = document.createElement('a');
    link.href = url;
    link.download = schema.name.replace(/[^\w.-]+/g, '_') + '_' + schema.version + '.json';
    link.click();
    URL.revokeObjectURL(url);
  }
  async run(): Promise<void> {
    const mapping = this.mapping();
    const session = this.waveform.session();
    if (!mapping || !session || this.analysisBusy()) return;
    if (!this.mappingValid()) {
      this.status.set('The mapping does not match this dump. Repair the signal bindings before analysis.');
      return;
    }
    const version = ++this.analysisVersion;
    this.analysisBusy.set(true);
    this.status.set(`Analyzing ${mapping.protocol.name}…`);
    try {
      const result = await this.waveform.engine.trace({
        sessionId: session.sessionId,
        signalIds: mappedSignalIds(mapping),
        start: session.minTime,
        end: session.maxTime,
      });
      if (version !== this.analysisVersion || this.waveform.session()?.sessionId !== session.sessionId)
        return;
      if (!result.ok) {
        this.status.set(result.error.message);
        return;
      }
      const analysis = analyzeProtocolMapping(mapping, result.value);
      this.analysis.set(analysis);
      const executable = (mapping.protocol.rules ?? []).filter((rule) => rule.check).length;
      this.status.set(
        !analysis.clockEdges
          ? `${mapping.protocol.name}: no active clock edges were found.`
          : !executable
            ? `${mapping.protocol.name}: this schema has no executable checks.`
            : `${mapping.protocol.name}: ${analysis.failed ? `${analysis.failed} violations` : 'all checked transactions passed'}${analysis.aborted ? `; ${analysis.aborted} aborted` : ''}.`,
      );
    } catch (cause) {
      if (version === this.analysisVersion)
        this.status.set(cause instanceof Error ? cause.message : 'Protocol analysis failed.');
    } finally {
      if (version === this.analysisVersion) this.analysisBusy.set(false);
    }
  }
}
