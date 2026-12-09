import { computed, effect, inject, Injectable, signal, untracked } from '@angular/core';
import { injectService, TOKENS } from '@core/di/providers';
import { validateResourceName, type ProjectSummary } from '@core/domain/models';
import { extractModuleDeclarations } from '@shared/utils/sourceCode';
import { WorkspaceStateService } from '@features/workspace/workspace-state.service';
import { readZipSourceTexts } from './readZipSourceTexts';
import { SOURCE_UPLOAD_TARGET_DIR } from './uploadTarget';
export interface ModuleCandidate {
  readonly name: string;
  readonly path: string;
}
@Injectable({ providedIn: 'root' })
export class NewProjectStateService {
  private readonly workspace = inject(WorkspaceStateService);
  private readonly port = injectService(TOKENS.WorkspaceFiles);
  private workspaceId: string | null = null;
  private scanVersion = 0;
  readonly step = signal(0);
  readonly name = signal('');
  readonly description = signal('');
  readonly topModule = signal('');
  readonly files = signal<readonly File[]>([]);
  readonly candidates = signal<readonly ModuleCandidate[]>([]);
  readonly scanProgress = signal<{ done: number; total: number } | null>(null);
  readonly scanError = signal('');
  readonly error = signal('');
  readonly busy = signal(false);
  readonly pendingProject = signal<ProjectSummary | null>(null);
  readonly validation = computed(() => validateResourceName(this.name(), { requireIdentifier: true }));
  readonly topModulePath = computed(
    () => this.candidates().find((candidate) => candidate.name === this.topModule())?.path ?? null,
  );
  readonly projectPath = computed(
    () => `${this.workspace.workspace()?.path ?? ''}/${this.validation().directoryName}`,
  );
  constructor() {
    effect(() => {
      const id = this.workspace.workspace()?.id ?? null;
      untracked(() => {
        if (id !== this.workspaceId) {
          this.workspaceId = id;
          this.reset();
        }
      });
    });
  }
  reset(): void {
    this.scanVersion++;
    this.step.set(0);
    this.name.set('');
    this.description.set('');
    this.topModule.set('');
    this.files.set([]);
    this.candidates.set([]);
    this.scanProgress.set(null);
    this.scanError.set('');
    this.error.set('');
    this.pendingProject.set(null);
  }
  next(): void {
    if (this.step() === 0 && !this.validation().valid) return;
    this.step.update((step) => Math.min(3, step + 1));
  }
  back(): void {
    this.step.update((step) => Math.max(0, step - 1));
  }
  addFiles(files: readonly File[]): void {
    if (this.busy() || this.pendingProject()) return;
    this.files.update((current) => [
      ...current,
      ...files.filter(
        (file) =>
          !current.some(
            (existing) =>
              existing.name === file.name &&
              existing.size === file.size &&
              existing.lastModified === file.lastModified,
          ),
      ),
    ]);
    void this.scan();
  }
  removeFile(index: number): void {
    if (this.busy() || this.pendingProject()) return;
    this.files.update((files) => files.filter((_, i) => i !== index));
    void this.scan();
  }
  private async scan(): Promise<void> {
    const version = ++this.scanVersion;
    const files = this.files();
    this.candidates.set([]);
    this.scanError.set('');
    if (!files.length) {
      this.scanProgress.set(null);
      return;
    }
    this.scanProgress.set({ done: 0, total: files.length });
    const failures: string[] = [];
    const entries = await Promise.all(
      files.map(async (file) => {
        try {
          return file.name.toLowerCase().endsWith('.zip')
            ? await readZipSourceTexts(file)
            : [{ path: file.name, text: await file.text() }];
        } catch {
          failures.push(file.name);
          return [];
        } finally {
          if (version === this.scanVersion)
            this.scanProgress.update((current) => (current ? { ...current, done: current.done + 1 } : null));
        }
      }),
    );
    if (version !== this.scanVersion) return;
    const byName = new Map<string, string>();
    for (const entry of entries.flat())
      for (const name of extractModuleDeclarations(entry.text))
        if (!byName.has(name)) byName.set(name, entry.path);
    this.candidates.set(
      [...byName].map(([name, path]) => ({ name, path })).sort((a, b) => a.name.localeCompare(b.name)),
    );
    this.scanProgress.set(null);
    if (failures.length)
      this.scanError.set(
        `Could not scan ${failures.join(', ')}. You can still upload the files and type the top module manually.`,
      );
  }
  async create(): Promise<ProjectSummary | null> {
    if (this.busy() || !this.validation().valid) return null;
    if (!this.workspace.workspace()) {
      // Entered from a just-created or just-opened workspace; reaching here without one is a navigation bug.
      this.error.set('No workspace is open — cannot create a project.');
      return null;
    }
    this.busy.set(true);
    this.error.set('');
    const workspaceId = this.workspace.workspace()!.id;
    try {
      let project = this.pendingProject();
      if (!project) {
        const result = await this.workspace.createProject({
          name: this.validation().directoryName,
          ...(this.topModule().trim() ? { topModule: this.topModule().trim() } : {}),
          ...(this.description().trim() ? { description: this.description().trim() } : {}),
        });
        if (!result.ok) {
          this.error.set(result.error.message);
          return null;
        }
        project = result.value;
        if (workspaceId !== this.workspace.workspace()?.id) return null;
        this.pendingProject.set(project);
      }
      if (this.files().length) {
        const imported = await this.port.importFiles(project.id, SOURCE_UPLOAD_TARGET_DIR, this.files());
        if (workspaceId !== this.workspace.workspace()?.id) return null;
        if (!imported.ok) {
          this.error.set(`Project created, but source upload failed: ${imported.error.message}`);
          return null;
        }
      }
      return project;
    } catch (cause) {
      if (workspaceId === this.workspace.workspace()?.id)
        this.error.set(cause instanceof Error ? cause.message : 'Could not create project.');
      return null;
    } finally {
      this.busy.set(false);
    }
  }
}
