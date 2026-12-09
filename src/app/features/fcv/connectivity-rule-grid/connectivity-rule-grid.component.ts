import { randomId } from '../../../shared/utils/id';
import { CdkDrag, CdkDragHandle, CdkDropList, type CdkDragDrop } from '@angular/cdk/drag-drop';
import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { NzButtonModule } from 'ng-zorro-antd/button';
import { NzDropDownModule } from 'ng-zorro-antd/dropdown';
import { NzFormModule } from 'ng-zorro-antd/form';
import { NzIconModule } from 'ng-zorro-antd/icon';
import { NzInputModule } from 'ng-zorro-antd/input';
import { NzMenuModule } from 'ng-zorro-antd/menu';
import { NzMessageService } from 'ng-zorro-antd/message';
import { NzModalModule } from 'ng-zorro-antd/modal';
import { NzProgressModule } from 'ng-zorro-antd/progress';
import { NzTableModule } from 'ng-zorro-antd/table';
import { NzTagModule } from 'ng-zorro-antd/tag';
import {
  CONNECTIVITY_RULES_RUN_PATH,
  CONNECTIVITY_RULE_COLUMNS,
  defaultConnectivityRuleRow,
  type ConnectivityRuleColumn,
  type ConnectivityRuleField,
  type ConnectivityRuleRow,
} from '@core/domain/models/connectivityRule';
import { ConnectivityStateService } from '../connectivity-state.service';
import { exportConnectivityRules, importConnectivityRules } from '../connectivityRuleIO';

interface EditorState {
  readonly mode: 'add' | 'edit';
  readonly row: ConnectivityRuleRow;
}

/** Roughly 50 visible steps regardless of file size, as React's import does. */
const importBatchSize = (total: number): number => Math.max(1, Math.ceil(total / 50));
const yieldToEventLoop = (): Promise<void> => new Promise((resolve) => setTimeout(resolve, 0));

@Component({
  selector: 'app-connectivity-rule-grid',
  standalone: true,
  imports: [
    CdkDrag,
    CdkDragHandle,
    CdkDropList,
    FormsModule,
    NzButtonModule,
    NzDropDownModule,
    NzFormModule,
    NzIconModule,
    NzInputModule,
    NzMenuModule,
    NzModalModule,
    NzProgressModule,
    NzTableModule,
    NzTagModule,
  ],
  templateUrl: './connectivity-rule-grid.component.html',
  styleUrl: './connectivity-rule-grid.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ConnectivityRuleGridComponent {
  readonly state = inject(ConnectivityStateService);
  private readonly message = inject(NzMessageService);
  readonly columns = CONNECTIVITY_RULE_COLUMNS;
  readonly Math = Math;
  readonly editor = signal<EditorState | null>(null);
  readonly progress = signal<{ label: string; done: number; total: number } | null>(null);
  readonly submitted = signal(false);
  readonly busy = computed(() => this.progress() !== null);
  readonly scrollX = `${44 + 76 + this.columns.reduce((total, c) => total + parseInt(this.width(c.key), 10), 0)}px`;
  readonly format = () => {
    const p = this.progress();
    return p ? `${p.label} ${p.done}/${p.total}` : '';
  };

  width(key: ConnectivityRuleField): string {
    return key === 'name' || key === 'src' || key === 'dest' ? '130px' : '150px';
  }

  openAdd(): void {
    this.submitted.set(false);
    this.editor.set({ mode: 'add', row: defaultConnectivityRuleRow(randomId()) });
  }
  openEdit(row: ConnectivityRuleRow): void {
    this.submitted.set(false);
    this.editor.set({ mode: 'edit', row });
  }
  setField(key: ConnectivityRuleField, value: string): void {
    this.editor.update((e) => (e ? { ...e, row: { ...e.row, [key]: value } } : e));
  }
  invalid(column: ConnectivityRuleColumn): boolean {
    const e = this.editor();
    return !!e && this.submitted() && column.mandatory && !String(e.row[column.key] ?? '').trim();
  }
  saveRow(): void {
    const e = this.editor();
    if (!e) return;
    this.submitted.set(true);
    if (this.columns.some((c) => this.invalid(c))) return;
    if (e.mode === 'add') this.state.replace([...this.state.rows(), e.row]);
    else this.state.replace(this.state.rows().map((r) => (r.id === e.row.id ? e.row : r)));
    this.editor.set(null);
  }
  reorder(event: CdkDragDrop<unknown>): void {
    if (event.previousIndex === event.currentIndex) return;
    const next = [...this.state.rows()];
    const [moved] = next.splice(event.previousIndex, 1);
    next.splice(event.currentIndex, 0, moved);
    this.state.replace(next);
  }
  exportRules(format: 'csv' | 'xlsx'): void {
    exportConnectivityRules(this.state.rows(), format);
    this.message.success(`Exported connectivity_rules.${format}`);
  }
  async importFile(event: Event): Promise<void> {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    input.value = '';
    if (!file) return;
    try {
      const imported = await importConnectivityRules(file);
      if (imported.length === 0) {
        this.state.error.set(`'${file.name}' had no data rows to import.`);
        return;
      }
      const batch = importBatchSize(imported.length);
      this.progress.set({ label: 'Importing', done: 0, total: imported.length });
      for (let done = 0; done < imported.length; done += batch) {
        const next = Math.min(done + batch, imported.length);
        this.state.replace(imported.slice(0, next));
        this.progress.set({ label: 'Importing', done: next, total: imported.length });
        await yieldToEventLoop();
      }
      this.message.success(
        `Imported ${imported.length} ${imported.length === 1 ? 'row' : 'rows'} from '${file.name}' — saved as ${CONNECTIVITY_RULES_RUN_PATH}.`,
      );
    } catch (error) {
      this.state.error.set(
        error instanceof Error ? error.message : `Could not read '${file.name}' as a CSV or Excel file.`,
      );
    } finally {
      this.progress.set(null);
    }
  }
}
