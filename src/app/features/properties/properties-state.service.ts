import { computed, effect, inject, Injectable, signal, untracked } from '@angular/core';
import { injectService, TOKENS } from '@core/di/providers';
import {
  parallelDisplayStatus,
  type ParallelPropertyResult,
  type ParallelAssume,
  type ParallelDisplayStatus,
  type ParallelResultsSummary,
} from '@core/domain/models';
import { domainError, type DomainError } from '@core/result/Result';
import { groupPropertyRows } from './groupPropertyRows';
import { ProjectFilesStateService } from '@features/project-files/project-files-state.service';
import { RunStateService } from '@features/run-log/run-state.service';
import { WorkspaceStateService } from '@features/workspace/workspace-state.service';

@Injectable({ providedIn: 'root' })
export class PropertiesStateService {
  private readonly port = injectService(TOKENS.ParallelResults);
  private readonly workspace = inject(WorkspaceStateService);
  private readonly files = inject(ProjectFilesStateService);
  private readonly run = inject(RunStateService);
  private readonly phase = computed(() => this.run.status()?.state);
  private readonly liveSummary = computed(() => this.summary()?.running === true);
  private generation = 0;
  private request = 0;
  private projectId: string | null = null;
  readonly summary = signal<ParallelResultsSummary | null>(null);
  readonly error = signal('');
  /** The same failure as `error`, typed for `app-async-boundary` (Retry, transport auto-retry). */
  readonly domainError = signal<DomainError | undefined>(undefined);
  readonly loading = signal(false);
  /**
   * Set when a run starts (React `propertiesRunStarted`): `run/work/` is being
   * rebuilt, so the first fetches routinely fail before the new summary.json
   * exists. Keeps the skeleton up and the error hidden until one settles.
   */
  readonly awaitingRunResults = signal(false);
  readonly query = signal('');
  /** Which tab is showing; kept here so it survives the screen's own remounts. */
  readonly tab = signal<'assert-cover' | 'assume'>('assert-cover');
  /** The Type filter (assert / cover) — view-only, separate from the tab. */
  readonly kindFilter = signal<readonly string[]>([]);
  readonly selectedAssume = signal<ParallelAssume | null>(null);
  readonly statusFilters = signal<readonly ParallelDisplayStatus[]>([]);
  readonly collapsedGroups = signal<ReadonlySet<string>>(new Set());
  readonly selected = signal<ParallelPropertyResult | null>(null);
  readonly rows = computed(() => {
    const query = this.query().trim().toLowerCase();
    return (this.summary()?.results ?? []).filter(
      (row) =>
        (!this.kindFilter().length || this.kindFilter().includes(row.kind)) &&
        (!this.statusFilters().length || this.statusFilters().includes(parallelDisplayStatus(row))) &&
        (!query || row.name.toLowerCase().includes(query)),
    );
  });
  readonly assumes = computed(() => {
    const query = this.query().trim().toLowerCase();
    return (this.summary()?.assumes ?? []).filter((row) => !query || row.name.toLowerCase().includes(query));
  });
  readonly groupedRows = computed(() => groupPropertyRows(this.rows()));
  readonly tableRows = computed(() =>
    this.groupedRows().flatMap((row) =>
      row.children
        ? [
            { row, child: false },
            ...(this.collapsedGroups().has(row.name)
              ? []
              : row.children.map((child) => ({ row: child, child: true }))),
          ]
        : [{ row, child: false }],
    ),
  );
  select(row: ParallelPropertyResult): void {
    this.selectedAssume.set(null);
    this.selected.set(row);
  }
  selectAssume(row: ParallelAssume): void {
    this.selected.set(null);
    this.selectedAssume.set(row);
  }
  /** A run was just started from this UI (React `propertiesRunStarted`). */
  runStarted(): void {
    this.query.set('');
    this.clearSelection();
    this.awaitingRunResults.set(true);
    void this.refresh();
  }
  clearSelection(): void {
    this.selected.set(null);
    this.selectedAssume.set(null);
  }
  toggleGroup(name: string): void {
    this.collapsedGroups.update((current) => {
      const next = new Set(current);
      if (next.has(name)) next.delete(name);
      else next.add(name);
      return next;
    });
  }
  readonly counts = computed(() => {
    const result = {
      proven: 0,
      falsified: 0,
      reachable: 0,
      unreachable: 0,
      running: 0,
    };
    for (const row of this.summary()?.results ?? []) result[parallelDisplayStatus(row)]++;
    return result;
  });
  constructor() {
    effect(() => {
      const event = this.files.watch();
      if (
        event?.type === 'changes' &&
        event.changes.some(
          (change) => change.path === 'summary.json' || change.path.endsWith('/summary.json'),
        )
      ) {
        untracked(() => void this.refresh());
      }
    });
    // A run that just finished gets one guaranteed refetch, rather than
    // trusting the file-watch socket alone to catch the final summary.json.
    let wasRunning = false;
    effect(() => {
      const running = this.phase() === 'running';
      untracked(() => {
        if (!running && wasRunning) void this.refresh();
        wasRunning = running;
      });
    });
    effect((onCleanup) => {
      const project = this.workspace.project();
      // The summary's own `running` keeps the poll going for a run this UI
      // never started (a run.tcl kicked off from a terminal or another tab).
      const status = this.liveSummary() ? 'running' : this.phase();
      untracked(() => {
        if (project?.id !== this.projectId) {
          this.generation++;
          this.projectId = project?.id ?? null;
          this.summary.set(null);
          this.clearSelection();
          this.collapsedGroups.set(new Set());
          this.error.set('');
          this.domainError.set(undefined);
          this.tab.set('assert-cover');
          this.query.set('');
          this.awaitingRunResults.set(false);
          if (project) void this.refresh();
        }
      });
      if (project && status === 'running') {
        const timer = setInterval(() => void this.refresh(), 2000);
        onCleanup(() => clearInterval(timer));
      }
    });
  }
  async refresh() {
    const projectId = this.projectId;
    if (!projectId) return;
    const generation = this.generation;
    const request = ++this.request;
    this.loading.set(true);
    try {
      const result = await this.port.getResults(projectId);
      if (generation !== this.generation || request !== this.request) return;
      if (result.ok) {
        this.summary.set(result.value);
        this.error.set('');
        this.domainError.set(undefined);
        const selected = this.selected();
        if (selected)
          this.selected.set(result.value.results.find((row) => row.name === selected.name) ?? null);
        const assumed = this.selectedAssume();
        if (assumed)
          this.selectedAssume.set(result.value.assumes.find((row) => row.name === assumed.name) ?? null);
      } else {
        this.error.set(result.error.message);
        this.domainError.set(result.error);
      }
    } catch (error) {
      if (generation === this.generation && request === this.request) {
        const message = error instanceof Error ? error.message : 'Could not load properties.';
        this.error.set(message);
        this.domainError.set(domainError('UNKNOWN', message));
      }
    } finally {
      if (request === this.request) {
        this.loading.set(false);
        this.awaitingRunResults.set(false);
      }
    }
  }
}
