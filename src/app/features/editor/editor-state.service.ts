import { computed, Injectable, signal } from '@angular/core';
import { injectService, TOKENS, SERVICE_CONTAINER } from '@core/di/providers';
import { inject } from '@angular/core';
import { domainError, err, ok, type DomainError, type Result } from '@core/result/Result';

export interface EditorDocument {
  readonly instanceId: number;
  readonly projectId: string;
  readonly path: string;
  readonly content: string;
  readonly savedContent: string;
  readonly revision: number;
}
const keyFor = (projectId: string, path: string) => JSON.stringify([projectId, path]);

@Injectable({ providedIn: 'root' })
export class EditorStateService {
  readonly reveal = signal<{
    projectId: string;
    path: string;
    line: number;
    column: number;
  } | null>(null);
  private readonly files = injectService(TOKENS.WorkspaceFiles);
  private readonly container = inject(SERVICE_CONTAINER);
  private readonly documentsState = signal<ReadonlyMap<string, EditorDocument>>(new Map());
  private readonly activeKey = signal<string | null>(null);
  private readonly errorState = signal<DomainError | null>(null);
  private readonly opening = new Map<string, Promise<Result<EditorDocument>>>();
  private readonly saving = new Map<string, Promise<Result<string>>>();
  private selectionVersion = 0;
  private nextDocumentId = 1;
  readonly documents = computed(() => [...this.documentsState().values()]);
  readonly active = computed(() => this.documentsState().get(this.activeKey() ?? '') ?? null);
  readonly dirtyDocuments = computed(() => this.documents().filter((d) => d.content !== d.savedContent));
  readonly error = this.errorState.asReadonly();

  async open(projectId: string, path: string): Promise<Result<EditorDocument>> {
    const key = keyFor(projectId, path);
    const version = ++this.selectionVersion;
    const existing = this.documentsState().get(key);
    if (existing) {
      this.activeKey.set(key);
      return ok(existing);
    }
    let pending = this.opening.get(key);
    if (!pending) {
      pending = this.readDocument(projectId, path).finally(() => this.opening.delete(key));
      this.opening.set(key, pending);
    }
    const result = await pending;
    if (result.ok && version === this.selectionVersion) this.activeKey.set(key);
    return result;
  }

  updateContent(projectId: string, path: string, content: string): void {
    const key = keyFor(projectId, path);
    const current = this.documentsState().get(key);
    if (!current || current.content === content) return;
    this.store(key, { ...current, content, revision: current.revision + 1 });
  }

  async save(projectId: string, path: string): Promise<Result<string>> {
    const key = keyFor(projectId, path);
    // Enqueue immediately: even three simultaneous saves must stay ordered.
    const preceding = this.saving.get(key);
    const pending = (async () => {
      if (preceding) await preceding;
      const document = this.documentsState().get(key);
      if (!document) return err(domainError('NOT_FOUND', 'File is not open.'));
      return this.writeDocument(key, document);
    })();
    this.saving.set(key, pending);
    try {
      return await pending;
    } finally {
      if (this.saving.get(key) === pending) this.saving.delete(key);
    }
  }

  async saveAll(): Promise<readonly Result<string>[]> {
    return Promise.all(this.dirtyDocuments().map((d) => this.save(d.projectId, d.path)));
  }

  close(projectId: string, path: string, discardChanges = false): Result<void> {
    const key = keyFor(projectId, path);
    const document = this.documentsState().get(key);
    if (document && document.content !== document.savedContent && !discardChanges) {
      return err(domainError('CONFLICT', 'Save or discard changes before closing this file.'));
    }
    this.documentsState.update((items) => {
      const next = new Map(items);
      next.delete(key);
      return next;
    });
    if (this.activeKey() === key) {
      this.selectionVersion++;
      this.activeKey.set([...this.documentsState().keys()].at(-1) ?? null);
    }
    return ok(undefined);
  }

  /** Closes many documents at once (Close Others / Close All); callers confirm dirty ones first. */
  closeMany(projectId: string, paths: readonly string[]): void {
    const closed = new Set(paths.map((path) => keyFor(projectId, path)));
    if (closed.size === 0) return;
    const keys = [...this.documentsState().keys()];
    const active = this.activeKey();
    const index = keys.findIndex((key) => closed.has(key));
    this.documentsState.update((items) => {
      const next = new Map(items);
      for (const key of closed) next.delete(key);
      return next;
    });
    if (active !== null && closed.has(active)) {
      this.selectionVersion++;
      const remaining = [...this.documentsState().keys()];
      this.activeKey.set(remaining[Math.min(index, remaining.length - 1)] ?? null);
    }
  }

  /** Exchanges two open documents' tab positions (React `explorerTabsSwapped`); no-op if either is not open. */
  swapDocuments(projectId: string, a: string, b: string): void {
    const keyA = keyFor(projectId, a);
    const keyB = keyFor(projectId, b);
    if (keyA === keyB) return;
    const entries = [...this.documentsState().entries()];
    const i = entries.findIndex(([key]) => key === keyA);
    const j = entries.findIndex(([key]) => key === keyB);
    if (i === -1 || j === -1) return;
    [entries[i], entries[j]] = [entries[j], entries[i]];
    this.documentsState.set(new Map(entries));
  }

  relocate(projectId: string, from: string, to: string): void {
    const prefix = from + '/';
    const active = this.activeKey();
    const next = new Map(this.documentsState());
    let activeNext = active;
    for (const [key, document] of this.documentsState()) {
      if (document.projectId !== projectId || (document.path !== from && !document.path.startsWith(prefix)))
        continue;
      const path = to + document.path.slice(from.length);
      const nextKey = keyFor(projectId, path);
      next.delete(key);
      next.set(nextKey, { ...document, path });
      if (active === key) activeNext = nextKey;
    }
    this.documentsState.set(next);
    this.activeKey.set(activeNext);
  }

  discardUnder(projectId: string, path: string): void {
    for (const document of this.documents()) {
      if (
        document.projectId === projectId &&
        (document.path === path || document.path.startsWith(path + '/'))
      )
        this.close(projectId, document.path, true);
    }
  }

  async refreshUnedited(projectId: string, path: string): Promise<void> {
    const key = keyFor(projectId, path);
    const document = this.documentsState().get(key);
    if (!document || document.content !== document.savedContent || this.saving.has(key)) return;
    const result = await this.readText(projectId, path);
    const current = this.documentsState().get(key);
    if (
      !current ||
      current.instanceId !== document.instanceId ||
      current.revision !== document.revision ||
      this.saving.has(key)
    )
      return;
    if (result.ok)
      this.store(key, {
        ...current,
        content: result.value,
        savedContent: result.value,
      });
    else this.errorState.set(result.error);
  }

  private async readDocument(projectId: string, path: string): Promise<Result<EditorDocument>> {
    const result = await this.readText(projectId, path);
    if (!result.ok) {
      this.errorState.set(result.error);
      return result;
    }
    const document: EditorDocument = {
      instanceId: this.nextDocumentId++,
      projectId,
      path,
      content: result.value,
      savedContent: result.value,
      revision: 0,
    };
    this.store(keyFor(projectId, path), document);
    return ok(document);
  }

  private async writeDocument(key: string, document: EditorDocument): Promise<Result<string>> {
    this.errorState.set(null);
    const legacy = document.projectId === 'legacy';
    const written = legacy
      ? await this.container.resolve(TOKENS.ProjectRepository).writeFile(document.path, document.content)
      : await this.files.writeFile(document.projectId, document.path, document.content);
    const result = written.ok ? ok(legacy ? document.content : (written.value as string)) : written;
    if (!result.ok) {
      this.errorState.set(result.error);
      return result;
    }
    const current = this.documentsState().get(key);
    if (current && current.instanceId === document.instanceId)
      this.store(key, {
        ...current,
        savedContent: result.value,
        ...(current.revision === document.revision ? { content: result.value } : {}),
      });
    return result;
  }

  private store(key: string, document: EditorDocument): void {
    this.documentsState.update((items) => new Map(items).set(key, document));
  }
  private readText(projectId: string, path: string): Promise<Result<string>> {
    return projectId === 'legacy'
      ? this.container.resolve(TOKENS.ProjectRepository).readFile(path)
      : this.files.readFile(projectId, path);
  }
}
