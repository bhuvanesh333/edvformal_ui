import { computed, Injectable, signal } from '@angular/core';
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
  private projectId: string | null = null;
  readonly config = signal<TclConfig>(createDefaultTclConfig());
  readonly busy = signal(false);
  readonly error = signal('');
  readonly saved = signal(false);
  readonly text = computed(() => generateTclText(this.config()));
  readonly validation = computed(() => this.validator.validate(this.config()));
  patch(patch: Partial<TclConfig>) {
    this.revision++;
    this.config.update((current) => ({ ...current, ...patch }));
    this.saved.set(false);
  }
  reset() {
    const current = this.config();
    this.revision++;
    this.config.set({ ...createDefaultTclConfig(), project: current.project, topModule: current.topModule });
    this.saved.set(false);
  }
  field(key: keyof TclConfig, value: unknown) {
    this.patch({ [key]: value } as Partial<TclConfig>);
  }
  async connect(projectId: string, name: string, topModule: string) {
    if (projectId === this.projectId) return;
    const generation = ++this.generation;
    this.projectId = projectId;
    this.error.set('');
    this.saved.set(false);
    this.busy.set(false);
    this.config.set({ ...createDefaultTclConfig(), project: name, topModule });
    const revision = ++this.revision;
    const result = await this.files.readFile(projectId, 'run/run.tcl');
    if (generation !== this.generation || revision !== this.revision) return;
    if (result.ok)
      this.config.update((current) => ({
        ...current,
        ...parseTclConfig(result.value),
      }));
    else if (result.error.code !== 'NOT_FOUND') this.error.set(result.error.message);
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
        if (generation === this.generation && revision === this.revision) this.saved.set(true);
        return true;
      }
      if (!result.ok) {
        if (generation === this.generation) this.error.set(result.error.message);
        return false;
      }
      if (generation === this.generation && revision === this.revision) this.saved.set(true);
      return true;
    } finally {
      if (generation === this.generation) this.busy.set(false);
    }
  }
}
