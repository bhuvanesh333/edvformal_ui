import { randomId } from '../../shared/utils/id';
import { computed, effect, Injectable, signal, untracked, inject, DestroyRef } from '@angular/core';
import { injectService, TOKENS } from '@core/di/providers';
import {
  CONNECTIVITY_RULES_RUN_PATH,
  CONNECTIVITY_RULE_DEFAULT_ROW_COUNT,
  defaultConnectivityRuleRow,
  type ConnectivityRuleField,
  type ConnectivityRuleRow,
} from '@core/domain/models';
import { connectivityRulesToFile, parseConnectivityRulesCsv } from './connectivityRuleIO';

const defaultRows = (): readonly ConnectivityRuleRow[] =>
  Array.from({ length: CONNECTIVITY_RULE_DEFAULT_ROW_COUNT }, () => defaultConnectivityRuleRow(randomId()));

@Injectable({ providedIn: 'root' })
export class ConnectivityStateService {
  private readonly files = injectService(TOKENS.WorkspaceFiles);
  private projectId: string | null = null;
  private version = 0;
  private readRequest = 0;
  private stopWatch: (() => void) | undefined;
  readonly externalChangePending = signal(false);
  readonly rows = signal<readonly ConnectivityRuleRow[]>(defaultRows());
  readonly error = signal('');
  readonly loading = signal(false);
  readonly dirty = signal(false);
  readonly saving = signal(false);
  readonly ready = signal(false);
  readonly completed = computed(
    () => this.rows().filter((row) => row.name.trim() && row.src.trim() && row.dest.trim()).length,
  );
  constructor() {
    inject(DestroyRef).onDestroy(() => this.stopWatch?.());
    effect((onCleanup) => {
      const rows = this.rows();
      const ready = this.ready();
      const dirty = this.dirty();
      const saving = this.saving();
      const external = this.externalChangePending();
      if (!ready || !dirty || saving || external) return;
      const timer = setTimeout(() => void untracked(() => this.save()), 800);
      onCleanup(() => clearTimeout(timer));
    });
  }
  async connect(projectId: string): Promise<void> {
    if (projectId === this.projectId) {
      await this.refresh();
      return;
    }
    this.stopWatch?.();
    this.version++;
    this.readRequest++;
    this.projectId = projectId;
    this.ready.set(false);
    this.dirty.set(false);
    this.saving.set(false);
    this.externalChangePending.set(false);
    this.rows.set(defaultRows());
    const generation = this.version;
    this.stopWatch = this.files.watch?.(projectId, '', (event) => {
      if (generation !== this.version) return;
      if (
        event.type === 'resync' ||
        (event.type === 'changes' &&
          event.changes.some(
            (change) =>
              change.path === CONNECTIVITY_RULES_RUN_PATH ||
              change.path.endsWith('/' + CONNECTIVITY_RULES_RUN_PATH),
          ))
      )
        void this.refresh();
    });
    await this.refresh();
  }
  async refresh(force = false): Promise<void> {
    const projectId = this.projectId;
    if (!projectId || this.saving()) return;
    if (this.dirty() && !force) {
      this.externalChangePending.set(true);
      return;
    }
    const version = this.version,
      request = ++this.readRequest,
      rows = this.rows();
    this.loading.set(true);
    this.error.set('');
    try {
      const result = await this.files.readFile(projectId, CONNECTIVITY_RULES_RUN_PATH);
      if (version !== this.version || request !== this.readRequest) return;
      if (rows !== this.rows()) {
        this.externalChangePending.set(true);
        return;
      }
      if (result.ok) {
        this.rows.set(parseConnectivityRulesCsv(result.value));
        this.dirty.set(false);
        this.externalChangePending.set(false);
      } else if (result.error.code === 'NOT_FOUND') {
        this.rows.set(defaultRows());
        this.dirty.set(false);
        this.externalChangePending.set(false);
      } else this.error.set(result.error.message);
    } catch (cause) {
      if (version === this.version)
        this.error.set(cause instanceof Error ? cause.message : 'Could not reload connectivity rules.');
    } finally {
      if (version === this.version && request === this.readRequest) {
        this.loading.set(false);
        this.ready.set(true);
      }
    }
  }
  update(id: string, key: ConnectivityRuleField, value: string) {
    this.rows.update((items) => items.map((row) => (row.id === id ? { ...row, [key]: value } : row)));
    this.dirty.set(true);
  }
  replace(rows: readonly ConnectivityRuleRow[]) {
    this.rows.set(rows);
    this.dirty.set(true);
  }
  add() {
    this.rows.update((items) => [...items, defaultConnectivityRuleRow(randomId())]);
    this.dirty.set(true);
  }
  remove(id: string) {
    this.rows.update((items) => items.filter((row) => row.id !== id));
    this.dirty.set(true);
  }
  async save(force = false) {
    const projectId = this.projectId;
    if (!projectId || this.saving() || (this.externalChangePending() && !force)) return;
    const rows = this.rows();
    const version = this.version;
    this.saving.set(true);
    this.error.set('');
    try {
      const file = connectivityRulesToFile(rows);
      const result = await this.files.importFiles(projectId, 'run', [file]);
      if (version !== this.version) return;
      if (!result.ok) this.error.set(result.error.message);
      else if (this.rows() === rows) {
        this.dirty.set(false);
        this.externalChangePending.set(false);
      }
    } finally {
      if (version === this.version) this.saving.set(false);
    }
  }
}
