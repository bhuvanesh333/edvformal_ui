import { randomId } from '../../shared/utils/id';
import { computed, effect, Injectable, signal, untracked } from '@angular/core';
import { injectService, TOKENS } from '@core/di/providers';
import {
  CONNECTIVITY_RULES_RUN_PATH,
  defaultConnectivityRuleRow,
  type ConnectivityRuleField,
  type ConnectivityRuleRow,
} from '@core/domain/models';
import { connectivityRulesToFile, parseConnectivityRulesCsv } from './connectivityRuleIO';

@Injectable({ providedIn: 'root' })
export class ConnectivityStateService {
  private readonly files = injectService(TOKENS.WorkspaceFiles);
  private projectId: string | null = null;
  private version = 0;
  readonly rows = signal<readonly ConnectivityRuleRow[]>([]);
  readonly error = signal('');
  readonly loading = signal(false);
  readonly dirty = signal(false);
  readonly saving = signal(false);
  readonly ready = signal(false);
  readonly completed = computed(
    () => this.rows().filter((row) => row.name.trim() && row.src.trim() && row.dest.trim()).length,
  );
  constructor() {
    effect((onCleanup) => {
      const rows = this.rows();
      const ready = this.ready();
      const dirty = this.dirty();
      const saving = this.saving();
      if (!ready || !dirty || saving) return;
      const timer = setTimeout(() => void untracked(() => this.save()), 800);
      onCleanup(() => clearTimeout(timer));
    });
  }
  async connect(projectId: string) {
    if (projectId === this.projectId) return;
    const version = ++this.version;
    this.ready.set(false);
    this.projectId = projectId;
    this.rows.set([]);
    this.dirty.set(false);
    this.error.set('');
    this.loading.set(true);
    try {
      const result = await this.files.readFile(projectId, CONNECTIVITY_RULES_RUN_PATH);
      if (version !== this.version) return;
      if (result.ok) this.rows.set(parseConnectivityRulesCsv(result.value));
      else if (result.error.code === 'NOT_FOUND')
        this.rows.set(Array.from({ length: 5 }, () => defaultConnectivityRuleRow(randomId())));
      else this.error.set(result.error.message);
      this.ready.set(true);
    } finally {
      if (version === this.version) this.loading.set(false);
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
  async save() {
    const projectId = this.projectId;
    if (!projectId || this.saving()) return;
    const rows = this.rows();
    const version = this.version;
    this.saving.set(true);
    this.error.set('');
    try {
      const file = connectivityRulesToFile(rows);
      const result = await this.files.importFiles(projectId, 'run', [file]);
      if (version !== this.version) return;
      if (!result.ok) this.error.set(result.error.message);
      else if (this.rows() === rows) this.dirty.set(false);
    } finally {
      this.saving.set(false);
    }
  }
}
