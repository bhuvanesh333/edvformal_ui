import { projectSourcePaths } from '@features/workspace/project-sources';
import { extractModuleDeclarations } from '@shared/utils/sourceCode';
import { computed, Injectable, signal, inject, DestroyRef } from '@angular/core';
import { injectService, TOKENS } from '@core/di/providers';
import type { TclConfig, TclSourceEntry } from '@core/domain/models/tcl';
import {
  createDefaultTclConfig,
  createParameterEntry,
  createSourceEntry,
  generateTclText,
} from '@core/services/TclConfigBuilder';
import { parseTclConfig } from '@core/services/TclParser';
import { TclValidator } from '@core/services/TclValidator';

@Injectable({ providedIn: 'root' })
export class TclStateService {
  private readonly files = injectService(TOKENS.WorkspaceFiles);
  private readonly validator = new TclValidator();
  private generation = 0;
  private revision = 0;
  private appliedRevision = 0;
  private syncRequest = 0;
  private stopWatch: (() => void) | undefined;
  readonly moduleCandidates = signal<readonly string[]>([]);
  readonly externalChangePending = signal(false);
  private projectId: string | null = null;
  readonly config = signal<TclConfig>(createDefaultTclConfig());
  readonly busy = signal(false);
  readonly error = signal('');
  readonly saved = signal(false);
  readonly text = computed(() => generateTclText(this.config()));
  readonly validation = computed(() => this.validator.validate(this.config()));
  constructor() {
    inject(DestroyRef).onDestroy(() => this.disconnect());
  }
  disconnect(): void {
    this.generation++;
    this.stopWatch?.();
    this.stopWatch = undefined;
    this.projectId = null;
    this.busy.set(false);
  }
  patch(patch: Partial<TclConfig>) {
    this.revision++;
    this.config.update((current) => ({ ...current, ...patch }));
    this.saved.set(false);
  }
  reset() {
    const current = this.config();
    this.revision++;
    this.config.set({
      ...createDefaultTclConfig(),
      project: current.project,
      topModule: current.topModule,
      appMode: current.appMode,
    });
    this.saved.set(false);
  }
  field(key: keyof TclConfig, value: unknown) {
    this.patch({ [key]: value } as Partial<TclConfig>);
  }
  async connect(projectId: string, name: string, topModule: string, appMode: TclConfig['appMode'] = 'FPV') {
    if (projectId === this.projectId) {
      if (this.config().appMode !== appMode) this.field('appMode', appMode);
      if (appMode === 'FCV' && !this.config().connectivityFile)
        this.field('connectivityFile', 'run/connectivity_rules.csv');
      return;
    }
    this.stopWatch?.();
    const generation = ++this.generation;
    this.projectId = projectId;
    this.error.set('');
    this.saved.set(false);
    this.busy.set(false);
    this.config.set({
      ...createDefaultTclConfig(),
      project: name,
      topModule,
      appMode,
      ...(appMode === 'FCV' ? { connectivityFile: 'run/connectivity_rules.csv' } : {}),
    });
    this.moduleCandidates.set(topModule ? [topModule] : []);
    this.externalChangePending.set(false);
    const revision = ++this.revision;
    this.appliedRevision = revision;
    this.stopWatch = this.files.watch?.(projectId, '', (event) => {
      if (generation !== this.generation) return;
      if (
        event.type === 'resync' ||
        (event.type === 'changes' && event.changes.some((change) => change.path === this.config().filename))
      )
        void this.synchronize();
    });
    const result = await this.files.readFile(projectId, 'run/run.tcl');
    if (generation !== this.generation || revision !== this.revision) return;
    if (result.ok) {
      const parsed = parseTclConfig(result.value);
      const sources = parsed.sources
        ? [
            ...parsed.sources,
            ...(['design', 'property'] as const)
              .filter((type) => !parsed.sources!.some((source) => source.type === type))
              .map((type) => createSourceEntry({ type })),
          ]
        : undefined;
      this.config.update((current) => ({
        ...current,
        ...parsed,
        ...(sources ? { sources } : {}),
        project: name,
        appMode,
      }));
    } else if (result.error.code !== 'NOT_FOUND') this.error.set(result.error.message);
    this.appliedRevision = this.revision;
    void this.prefillSources(generation);
  }
  async synchronize(force = false): Promise<void> {
    const projectId = this.projectId;
    if (!projectId || this.busy()) return;
    if (!force && this.revision !== this.appliedRevision) {
      this.externalChangePending.set(true);
      return;
    }
    const request = ++this.syncRequest;
    const generation = this.generation,
      revision = this.revision,
      filename = this.config().filename;
    const result = await this.files.readFile(projectId, filename);
    if (
      request !== this.syncRequest ||
      generation !== this.generation ||
      revision !== this.revision ||
      filename !== this.config().filename
    )
      return;
    if (!result.ok) {
      if (result.error.code !== 'NOT_FOUND') this.error.set(result.error.message);
      return;
    }
    const parsed = parseTclConfig(result.value);
    this.config.update((current) => ({
      ...current,
      ...parsed,
      project: current.project,
      appMode: current.appMode,
      sources: parsed.sources
        ? [
            ...parsed.sources,
            ...(['design', 'property'] as const)
              .filter((type) => !parsed.sources!.some((source) => source.type === type))
              .map((type) => createSourceEntry({ type })),
          ]
        : current.sources,
    }));
    this.appliedRevision = this.revision;
    this.externalChangePending.set(false);
    this.error.set('');
  }
  private async prefillSources(generation: number): Promise<void> {
    const projectId = this.projectId,
      revision = this.revision;
    if (!projectId || typeof this.files.listDirectory !== 'function') return;
    try {
      const paths = await projectSourcePaths(this.files, projectId);
      if (generation !== this.generation) return;
      const modules = new Set(this.moduleCandidates());
      for (const path of paths) {
        if (generation !== this.generation) return;
        const read = await this.files.readFile(projectId, path);
        if (read.ok) for (const name of extractModuleDeclarations(read.value)) modules.add(name);
      }
      if (generation !== this.generation) return;
      this.moduleCandidates.set([...modules].sort());
      if (revision !== this.revision) return;
      this.config.update((current) => ({
        ...current,
        sources: current.sources.map((source) =>
          source.paths.trim() || source.fileList.trim()
            ? source
            : {
                ...source,
                paths: paths
                  .filter((path) =>
                    source.type === 'property'
                      ? path.startsWith('props/') || /\.sva$/i.test(path)
                      : !path.startsWith('props/') && !/\.sva$/i.test(path),
                  )
                  .map((path) => '../' + path)
                  .join('\n'),
              },
        ),
      }));
    } catch (cause) {
      if (generation === this.generation)
        this.error.set(cause instanceof Error ? cause.message : 'Could not inspect project sources.');
    }
  }
  source(id: string, patch: Partial<TclSourceEntry>) {
    this.patch({
      sources: this.config().sources.map((source) => (source.id === id ? { ...source, ...patch } : source)),
    });
  }
  addParameter() {
    this.patch({ parameters: [...this.config().parameters, createParameterEntry()] });
  }
  changeParameter(id: string, patch: Partial<{ name: string; value: string }>) {
    this.patch({
      parameters: this.config().parameters.map((p) => (p.id === id ? { ...p, ...patch } : p)),
    });
  }
  removeParameter(id: string) {
    this.patch({ parameters: this.config().parameters.filter((p) => p.id !== id) });
  }
  changeDefine(id: string, patch: Partial<{ name: string; value: string }>) {
    this.patch({ defines: this.config().defines.map((d) => (d.id === id ? { ...d, ...patch } : d)) });
  }
  removeDefine(id: string) {
    this.patch({ defines: this.config().defines.filter((d) => d.id !== id) });
  }
  addSource() {
    this.patch({ sources: [...this.config().sources, createSourceEntry()] });
  }
  removeSource(id: string) {
    this.patch({
      sources: this.config().sources.filter((source) => source.id !== id),
    });
  }
  async save(): Promise<boolean> {
    if (!this.projectId || this.busy()) return false;
    if (!this.validation().isValid) {
      this.error.set('Resolve validation errors before saving.');
      return false;
    }
    const projectId = this.projectId;
    const config = this.config();
    const text = this.text();
    const generation = this.generation;
    const revision = this.revision;
    this.busy.set(true);
    this.error.set('');
    try {
      let result = await this.files.writeFile(projectId, config.filename, text);
      if (!result.ok && result.error.code === 'NOT_FOUND') {
        const created = await this.files.createEntry(projectId, config.filename, { content: text });
        if (!created.ok) {
          if (generation === this.generation) this.error.set(created.error.message);
          return false;
        }
        if (generation === this.generation && revision === this.revision) {
          this.saved.set(true);
          this.appliedRevision = revision;
          this.externalChangePending.set(false);
        }
        return true;
      }
      if (!result.ok) {
        if (generation === this.generation) this.error.set(result.error.message);
        return false;
      }
      if (generation === this.generation && revision === this.revision) {
        this.saved.set(true);
        this.appliedRevision = revision;
        this.externalChangePending.set(false);
      }
      return true;
    } finally {
      if (generation === this.generation) this.busy.set(false);
    }
  }
}
