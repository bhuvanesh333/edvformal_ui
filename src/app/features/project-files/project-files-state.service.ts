import { DestroyRef, inject, Injectable, signal } from '@angular/core';
import { injectService, TOKENS } from '@core/di/providers';
import type { WorkspaceDirectory, WorkspaceWatchEvent } from '@core/domain/models';
import type { Unsubscribe } from '@core/ports';
import type { DomainError } from '@core/result/Result';
import { EditorStateService } from '@features/editor/editor-state.service';

@Injectable({ providedIn: 'root' })
export class ProjectFilesStateService {
  readonly port = injectService(TOKENS.WorkspaceFiles);
  private readonly editor = inject(EditorStateService);
  private readonly directoriesState = signal<ReadonlyMap<string, WorkspaceDirectory>>(new Map());
  private readonly errorState = signal<DomainError | null>(null);
  private readonly pendingState = signal(0);
  private readonly watchState = signal<WorkspaceWatchEvent | null>(null);
  private readonly revisions = new Map<string, number>();
  private unsubscribe: Unsubscribe | null = null;
  private generation = 0;
  private projectId: string | null = null;
  readonly directories = this.directoriesState.asReadonly();
  readonly error = this.errorState.asReadonly();
  readonly pending = this.pendingState.asReadonly();
  readonly watch = this.watchState.asReadonly();

  constructor() {
    inject(DestroyRef).onDestroy(() => this.disconnect());
  }

  async connect(projectId: string): Promise<void> {
    this.disconnect();
    this.projectId = projectId;
    const generation = this.generation;
    this.unsubscribe = this.port.watch(projectId, '', (event) => {
      if (generation !== this.generation) return;
      this.watchState.set(event);
      if (event.type === 'changes') {
        for (const change of event.changes) {
          if (change.kind === 'modified' && !change.isDirectory)
            void this.editor.refreshUnedited(projectId, change.path);
        }
      }
      if (event.type === 'resync' || event.type === 'changes') {
        for (const path of this.directoriesState().keys()) void this.loadDirectory(path);
      }
    });
    await this.loadDirectory('');
  }

  disconnect(): void {
    this.generation++;
    this.unsubscribe?.();
    this.unsubscribe = null;
    this.projectId = null;
    this.directoriesState.set(new Map());
    this.errorState.set(null);
    this.watchState.set(null);
    this.revisions.clear();
  }

  async loadDirectory(path = ''): Promise<void> {
    const projectId = this.projectId;
    if (!projectId) return;
    const generation = this.generation;
    const revision = (this.revisions.get(path) ?? 0) + 1;
    this.revisions.set(path, revision);
    this.pendingState.update((n) => n + 1);
    try {
      const result = await this.port.listDirectory(projectId, path, 1);
      if (generation !== this.generation || this.revisions.get(path) !== revision) return;
      if (result.ok) {
        this.errorState.set(null);
        this.directoriesState.update((items) => new Map(items).set(path, result.value));
      } else this.errorState.set(result.error);
    } finally {
      this.pendingState.update((n) => n - 1);
    }
  }
}
