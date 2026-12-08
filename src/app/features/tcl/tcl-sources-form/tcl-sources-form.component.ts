import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { NzAlertModule } from 'ng-zorro-antd/alert';
import { NzButtonModule } from 'ng-zorro-antd/button';
import { NzDividerModule } from 'ng-zorro-antd/divider';
import { NzIconModule } from 'ng-zorro-antd/icon';
import { NzInputModule } from 'ng-zorro-antd/input';
import { NzSelectModule } from 'ng-zorro-antd/select';
import { NzTagModule } from 'ng-zorro-antd/tag';
import { TCL_SOURCE_FORMATS, type TclSourceEntry } from '@core/domain/models/tcl';
import { TclSourceFileBrowserModalComponent } from '../tcl-source-file-browser-modal/tcl-source-file-browser-modal.component';
import { TclStateService } from '../tcl-state.service';

type SourceFlag = 'incdir' | 'define' | 'undefine';
interface FlagRow {
  type: SourceFlag;
  value: string;
}
const toEntries = (value: string): string[] => value.split(/\s+/).filter(Boolean);
const fromEntries = (entries: readonly string[]): string => entries.filter((v) => v.trim()).join(' ');
const group = (rows: readonly FlagRow[]) => ({
  incdir: fromEntries(rows.filter((r) => r.type === 'incdir').map((r) => r.value)),
  define: fromEntries(rows.filter((r) => r.type === 'define').map((r) => r.value)),
  undefine: fromEntries(rows.filter((r) => r.type === 'undefine').map((r) => r.value)),
});

@Component({
  selector: 'app-tcl-sources-form',
  standalone: true,
  imports: [
    FormsModule,
    NzAlertModule,
    NzButtonModule,
    NzDividerModule,
    NzIconModule,
    NzInputModule,
    NzSelectModule,
    NzTagModule,
    TclSourceFileBrowserModalComponent,
  ],
  templateUrl: './tcl-sources-form.component.html',
  styleUrl: './tcl-sources-form.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class TclSourcesFormComponent {
  readonly browsing = signal<{ id: string; paths: string; type: string; fileList: boolean } | null>(null);
  readonly state = inject(TclStateService);
  readonly typeColor = { design: 'cyan', property: 'gold', generic: 'default' } as const;
  readonly formats = TCL_SOURCE_FORMATS.map((value) => ({ value, label: value }));
  readonly flagOptions = [
    { value: 'incdir', label: '-incdir' },
    { value: 'define', label: '-define' },
    { value: 'undefine', label: '-undefine' },
  ];
  /** Editable flag rows per source; reseeded whenever the config strings change from outside. */
  private readonly rowCache = new Map<string, FlagRow[]>();
  rows(source: TclSourceEntry): FlagRow[] {
    const cached = this.rowCache.get(source.id);
    const g = cached ? group(cached) : null;
    if (g && g.incdir === source.incdir && g.define === source.define && g.undefine === source.undefine)
      return cached!;
    const seeded: FlagRow[] = [
      ...toEntries(source.incdir).map((value): FlagRow => ({ type: 'incdir', value })),
      ...toEntries(source.define).map((value): FlagRow => ({ type: 'define', value })),
      ...toEntries(source.undefine).map((value): FlagRow => ({ type: 'undefine', value })),
    ];
    const rows = seeded.length ? seeded : [{ type: 'define' as const, value: '' }];
    this.rowCache.set(source.id, rows);
    return rows;
  }
  private commit(source: TclSourceEntry, rows: FlagRow[]): void {
    this.rowCache.set(source.id, rows);
    this.state.source(source.id, group(rows));
  }
  setRow(source: TclSourceEntry, index: number, patch: Partial<FlagRow>): void {
    this.commit(
      source,
      this.rows(source).map((row, i) => (i === index ? { ...row, ...patch } : row)),
    );
  }
  addRow(source: TclSourceEntry): void {
    const rows = this.rows(source);
    this.commit(source, [...rows, { type: rows[rows.length - 1]?.type ?? 'define', value: '' }]);
  }
  removeRow(source: TclSourceEntry, index: number): void {
    const rows = this.rows(source);
    this.commit(
      source,
      rows.length > 1 ? rows.filter((_, i) => i !== index) : [{ type: 'define', value: '' }],
    );
  }
}
