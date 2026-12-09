import { computed, inject, Injectable, signal } from '@angular/core';
import { injectService, TOKENS } from '@core/di/providers';
import type { SbyConfig, SbyEngine, SbyEngineTool, SbyOverride } from '@core/domain/models';
import { SBY_ENGINE_CATALOG } from '@core/domain/models';
import {
  createDefaultSbyConfig,
  createEngine,
  createFileEntry,
  createOverride,
  generateSbyText,
} from '@core/services/SbyConfigBuilder';
import { SbyValidator } from '@core/services/SbyValidator';
import { WorkspaceStateService } from '@features/workspace/workspace-state.service';

@Injectable({ providedIn: 'root' })
export class SbyStateService {
  private readonly repository = injectService(TOKENS.SbyRepository);
  private readonly projectRepository = injectService(TOKENS.ProjectRepository);
  private readonly files = injectService(TOKENS.WorkspaceFiles);
  private readonly workspace = inject(WorkspaceStateService);
  private readonly validator = new SbyValidator();
  private revision = 0;
  readonly config = signal(createDefaultSbyConfig());
  readonly collapsed = signal<readonly string[]>(['overrides']);
  readonly text = computed(() => generateSbyText(this.config()));
  readonly validation = computed(() => this.validator.validate(this.config()));
  readonly operation = signal<'save' | 'run' | 'import' | null>(null);
  readonly busy = computed(() => this.operation() !== null);
  readonly error = signal('');
  readonly status = signal('');

  patch(patch: Partial<SbyConfig>): void {
    this.revision++;
    this.config.update((current) => ({ ...current, ...patch }));
    this.status.set('');
  }
  field(key: keyof SbyConfig, value: unknown): void {
    this.patch({ [key]: value } as Partial<SbyConfig>);
  }
  reset(): void {
    this.revision++;
    this.config.set(createDefaultSbyConfig());
    this.error.set('');
    this.status.set('');
  }
  toggle(key: string, open: boolean): void {
    this.collapsed.update((items) =>
      open ? items.filter((item) => item !== key) : [...new Set([...items, key])],
    );
  }
  addEngine(): void {
    this.patch({ engines: [...this.config().engines, createEngine({ solver: 'z3' })] });
  }
  engine(id: string, patch: Partial<Omit<SbyEngine, 'id'>>): void {
    this.patch({
      engines: this.config().engines.map((engine) => (engine.id === id ? { ...engine, ...patch } : engine)),
    });
  }
  engineTool(id: string, tool: SbyEngineTool): void {
    this.engine(id, { tool, solver: SBY_ENGINE_CATALOG[tool][0] });
  }
  removeEngine(id: string): void {
    if (this.config().engines.length > 1)
      this.patch({ engines: this.config().engines.filter((engine) => engine.id !== id) });
  }
  addFile(): void {
    this.patch({ files: [...this.config().files, createFileEntry()] });
  }
  filePath(id: string, path: string): void {
    this.patch({ files: this.config().files.map((file) => (file.id === id ? { ...file, path } : file)) });
  }
  removeFile(id: string): void {
    this.patch({ files: this.config().files.filter((file) => file.id !== id) });
  }
  addOverride(): void {
    this.patch({ overrides: [...this.config().overrides, createOverride()] });
  }
  override(id: string, key: 'task' | 'key' | 'value', value: string): void {
    this.patch({
      overrides: this.config().overrides.map((entry) =>
        entry.id === id ? ({ ...entry, [key]: value } as SbyOverride) : entry,
      ),
    });
  }
  removeOverride(id: string): void {
    this.patch({ overrides: this.config().overrides.filter((entry) => entry.id !== id) });
  }

  async importProject(): Promise<boolean> {
    if (this.busy()) return false;
    this.operation.set('import');
    this.error.set('');
    const project = this.workspace.project();
    const revision = this.revision;
    try {
      let topModule = project?.topModule ?? '';
      const imported: { path: string; isTop: boolean; isSva: boolean }[] = [];
      if (project) {
        const pending = [''];
        const visited = new Set<string>();
        while (pending.length) {
          const path = pending.shift()!;
          if (visited.has(path)) continue;
          visited.add(path);
          const result = await this.files.listDirectory(project.id, path, 1);
          if (!result.ok) throw new Error(result.error.message);
          if (result.value.truncated)
            throw new Error(
              'The project file listing was truncated. Import files manually or narrow the project source directories.',
            );
          for (const entry of result.value.entries) {
            if (entry.isDirectory && !/^(run|work)(\/|$)/.test(entry.path)) pending.push(entry.path);
            else if (!entry.isDirectory && /\.(sv|svh|sva|v|vh)$/i.test(entry.path)) {
              imported.push({
                path: entry.path,
                isTop: entry.name.replace(/\.[^.]+$/, '') === topModule,
                isSva: /\.sva$/i.test(entry.path),
              });
            }
          }
        }
      } else {
        const [sources, current] = await Promise.all([
          this.projectRepository.listSourceFiles(),
          this.projectRepository.getCurrent(),
        ]);
        if (!sources.ok) throw new Error(sources.error.message);
        if (current.ok) topModule = current.value.topModule;
        imported.push(
          ...sources.value.map((file) => ({
            path: file.path,
            isTop: file.isTop,
            isSva: file.kind === 'sva',
          })),
        );
      }
      if (revision !== this.revision || this.workspace.project()?.id !== project?.id) return false;
      this.patch({
        files: imported.map((file) => createFileEntry(file.path, file.isTop)),
        slangFiles: imported
          .filter((file) => !file.isSva)
          .map((file) => file.path)
          .join(' \\\n             '),
        ...(topModule ? { topModule } : {}),
      });
      this.status.set(
        `Imported ${imported.length} files from the project${topModule ? ' (top ' + topModule + ')' : ''}.`,
      );
      return true;
    } catch (cause) {
      this.error.set(cause instanceof Error ? cause.message : 'Could not import project sources.');
      return false;
    } finally {
      this.operation.set(null);
    }
  }

  async save(run = false): Promise<boolean> {
    if (this.busy()) return false;
    if (!this.validation().isValid) {
      this.error.set(
        `Fix ${this.validation().errorCount} error(s) before ${run ? 'running' : 'generating'}.`,
      );
      return false;
    }
    const config = this.config();
    this.operation.set(run ? 'run' : 'save');
    this.error.set('');
    this.status.set('');
    try {
      const result = run
        ? await this.repository.run(config)
        : await this.repository.writeSby(config.filename, generateSbyText(config));
      if (!result.ok) {
        this.error.set(result.error.message);
        return false;
      }
      this.status.set(
        run ? `sby -f ${config.filename} — proof started` : `Generated ${config.filename} — ready to run`,
      );
      return true;
    } catch (cause) {
      this.error.set(cause instanceof Error ? cause.message : 'Could not save the configuration.');
      return false;
    } finally {
      this.operation.set(null);
    }
  }
}
