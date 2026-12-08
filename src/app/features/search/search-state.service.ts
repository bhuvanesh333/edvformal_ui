import { DestroyRef, inject, Injectable, signal } from '@angular/core';
import { injectService, TOKENS } from '@core/di/providers';
import type { SearchMatch, SearchOptions, SearchSummary } from '@core/ports';

@Injectable({ providedIn: 'root' })
export class SearchStateService {
  private readonly port = injectService(TOKENS.Search);
  private controller: AbortController | null = null;
  private version = 0;
  readonly matches = signal<readonly SearchMatch[]>([]);
  readonly summary = signal<SearchSummary | null>(null);
  readonly loading = signal(false);
  readonly error = signal('');
  constructor() {
    inject(DestroyRef).onDestroy(() => this.cancel());
  }
  cancel() {
    this.version++;
    this.controller?.abort();
    this.controller = null;
    this.loading.set(false);
  }
  clear() {
    this.cancel();
    this.matches.set([]);
    this.summary.set(null);
    this.error.set('');
  }
  async search(projectId: string, query: string, options: SearchOptions = {}) {
    this.cancel();
    this.matches.set([]);
    this.summary.set(null);
    this.error.set('');
    if (!query.trim()) return;
    const version = this.version;
    const controller = new AbortController();
    this.controller = controller;
    this.loading.set(true);
    try {
      const result = await this.port.search(
        projectId,
        query,
        (match) => {
          if (version === this.version) this.matches.update((items) => [...items, match]);
        },
        { ...options, signal: controller.signal },
      );
      if (version !== this.version) return;
      if (result.ok) this.summary.set(result.value);
      else this.error.set(result.error.message);
    } catch (error) {
      if (version === this.version && !controller.signal.aborted)
        this.error.set(error instanceof Error ? error.message : 'Search failed.');
    } finally {
      if (version === this.version) {
        this.loading.set(false);
        this.controller = null;
      }
    }
  }
}
