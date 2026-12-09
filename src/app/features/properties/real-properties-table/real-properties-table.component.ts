import { ChangeDetectionStrategy, Component, computed, HostListener, inject, signal } from '@angular/core';
import { NgTemplateOutlet } from '@angular/common';
import { FormsModule } from '@angular/forms';
import {
  parallelDisplayStatus,
  parallelStatusShowsDepth,
  type ParallelDisplayStatus,
  type ParallelPropertyResult,
} from '@core/domain/models';
import { RunStateService } from '@features/run-log/run-state.service';
import { loadPropertyDetailWidth, savePropertyDetailWidth } from '@infra/storage/propertyDetailWidth';
import { AsyncBoundaryComponent } from '@shared/components/async-boundary/async-boundary.component';
import { EmptyStateComponent } from '@shared/components/empty-state/empty-state.component';
import { PanelComponent } from '@shared/components/panel/panel.component';
import {
  ReadoutHeaderComponent,
  type ReadoutMetric,
} from '@shared/components/readout-header/readout-header.component';
import { ScreenContainerComponent } from '@shared/components/screen-container/screen-container.component';
import { NzButtonModule } from 'ng-zorro-antd/button';
import { NzCheckboxModule } from 'ng-zorro-antd/checkbox';
import { NzContextMenuService, NzDropDownModule, type NzDropdownMenuComponent } from 'ng-zorro-antd/dropdown';
import { NzEmptyModule } from 'ng-zorro-antd/empty';
import { NzIconModule } from 'ng-zorro-antd/icon';
import { NzInputModule } from 'ng-zorro-antd/input';
import { NzMenuModule } from 'ng-zorro-antd/menu';
import { NzPopoverModule } from 'ng-zorro-antd/popover';
import { NzSelectModule } from 'ng-zorro-antd/select';
import { NzSkeletonModule } from 'ng-zorro-antd/skeleton';
import { NzTableModule } from 'ng-zorro-antd/table';
import { NzTabsModule } from 'ng-zorro-antd/tabs';
import { DisplayStatusTagComponent } from '../display-status-tag/display-status-tag.component';
import { DISPLAY_STATUS_PRESENTATION } from '../displayStatusPresentation';
import { isGroupRow, type PropertyRow } from '../groupPropertyRows';
import { PropertiesStateService } from '../properties-state.service';
import { PropertyActionsService } from '../property-actions.service';
import { PropertyDetailPaneComponent } from '../property-detail-pane/property-detail-pane.component';
import { clampWidth, computeMaxWidth, defaultWidthFor, MIN_WIDTH } from '../propertyDetailSizing';

type ColumnKey =
  | 'status'
  | 'type'
  | 'name'
  | 'engine'
  | 'depth'
  | 'time'
  | 'traces'
  | 'src'
  | 'dest'
  | 'enable';
interface Column {
  readonly key: ColumnKey;
  readonly label: string;
  readonly width?: number;
  readonly right?: boolean;
}

/**
 * "Name" is the row's identity and "Status" the answer the table exists to
 * give, so neither is offered in the show/hide list.
 */
const ALWAYS_VISIBLE: ReadonlySet<ColumnKey> = new Set(['name', 'status']);

/**
 * The real-project Properties table: `edv-parallel`'s own report, read back
 * (React `RealPropertiesTable`). Assert and cover share a tab because they
 * share a verdict shape; assume gets its own, since assumes are source-parsed
 * names, not run results.
 */
@Component({
  selector: 'app-real-properties-table',
  standalone: true,
  imports: [
    AsyncBoundaryComponent,
    DisplayStatusTagComponent,
    EmptyStateComponent,
    FormsModule,
    NgTemplateOutlet,
    NzButtonModule,
    NzCheckboxModule,
    NzDropDownModule,
    NzEmptyModule,
    NzIconModule,
    NzInputModule,
    NzMenuModule,
    NzPopoverModule,
    NzSelectModule,
    NzSkeletonModule,
    NzTableModule,
    NzTabsModule,
    PanelComponent,
    PropertyDetailPaneComponent,
    ReadoutHeaderComponent,
    ScreenContainerComponent,
  ],
  templateUrl: './real-properties-table.component.html',
  styleUrl: './real-properties-table.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class RealPropertiesTableComponent {
  readonly state = inject(PropertiesStateService);
  readonly actions = inject(PropertyActionsService);
  readonly run = inject(RunStateService);
  private readonly contextMenu = inject(NzContextMenuService);
  readonly presentation = DISPLAY_STATUS_PRESENTATION;
  readonly statuses = Object.keys(DISPLAY_STATUS_PRESENTATION) as ParallelDisplayStatus[];
  readonly status = parallelDisplayStatus;
  readonly showsDepth = parallelStatusShowsDepth;
  readonly isGroup = isGroupRow;
  readonly isFcv = this.actions.isFcv;
  /** The row whose name was right-clicked. */
  readonly menuRow = signal<ParallelPropertyResult | null>(null);

  /** Skeleton while the first load is in flight, or while a just-started run settles. */
  readonly showSkeleton = computed(
    () => (this.state.loading() && !this.state.summary()) || this.state.awaitingRunResults(),
  );

  readonly metrics = computed<readonly ReadoutMetric[]>(() => {
    const counts = this.state.counts();
    return [
      // Only while a run is in flight — a permanent "running 0" tile is noise.
      ...(counts.running > 0
        ? [{ key: 'running', label: 'running', value: counts.running, tone: 'neutral' as const }]
        : []),
      { key: 'proven', label: 'proven', value: counts.proven, tone: 'success' },
      { key: 'falsified', label: 'falsified', value: counts.falsified, tone: 'error' },
      { key: 'reachable', label: 'reachable', value: counts.reachable, tone: 'success' },
      { key: 'unreachable', label: 'unreachable', value: counts.unreachable, tone: 'error' },
      { key: 'total', label: 'total', value: this.state.summary()?.results.length ?? 0, tone: 'neutral' },
    ];
  });

  readonly columns = computed<readonly Column[]>(() => {
    const mode = this.actions.fcvMode();
    const status: Column = { key: 'status', label: 'Status', width: 140 };
    if (this.isFcv())
      return [
        // `-extract_only` has no pass/fail verdict for a Status column to show.
        ...(mode === 'extract_only' ? [] : [status]),
        { key: 'name', label: 'Name' },
        { key: 'src', label: 'Src' },
        { key: 'dest', label: 'Dest' },
        // Extraction moves `enable` into the detail pane as an expected/actual row.
        ...(mode === 'extraction' ? [] : [{ key: 'enable' as const, label: 'Enable' }]),
      ];
    return [
      status,
      { key: 'type', label: 'Type', width: 80 },
      { key: 'name', label: 'Name' },
      { key: 'engine', label: 'Engine', width: 100 },
      { key: 'depth', label: 'Depth', width: 110, right: true },
      { key: 'time', label: 'Time (s)', width: 90, right: true },
      { key: 'traces', label: 'Traces', width: 80, right: true },
    ];
  });
  /** Minimum table width: fixed columns plus room for the flexible Name column,
   * so a narrow panel scrolls sideways instead of squeezing Name to nothing. */
  readonly scrollX = computed(() =>
    this.visibleColumns().reduce((sum, column) => sum + (column.width ?? 240), 0),
  );
  readonly hidden = signal<ReadonlySet<ColumnKey>>(new Set());
  readonly optionalColumns = computed(() =>
    this.columns().filter((column) => !ALWAYS_VISIBLE.has(column.key)),
  );
  readonly visibleColumns = computed(() =>
    this.columns().filter((column) => ALWAYS_VISIBLE.has(column.key) || !this.hidden().has(column.key)),
  );
  /** Checkbox-group options and checked values for the Columns popover. */
  readonly columnOptions = computed(() =>
    this.optionalColumns().map((column) => ({ label: column.label, value: column.key })),
  );
  readonly checkedColumns = computed(() =>
    this.optionalColumns()
      .map((column) => column.key)
      .filter((key) => !this.hidden().has(key)),
  );

  readonly chosenWidth = signal<number | null>(loadPropertyDetailWidth());
  readonly minWidth = MIN_WIDTH;
  readonly maxWidth = signal(computeMaxWidth());
  readonly width = computed(() =>
    clampWidth(this.chosenWidth() ?? defaultWidthFor(this.actions.fcvMode()), this.maxWidth()),
  );
  @HostListener('window:resize') resize(): void {
    this.maxWidth.set(computeMaxWidth());
  }

  setColumns(checked: readonly (string | number)[]): void {
    const keep = new Set(checked);
    this.hidden.set(
      new Set(
        this.optionalColumns()
          .map((column) => column.key)
          .filter((key) => !keep.has(key)),
      ),
    );
  }

  /** The name cell's right-click menu; entries that would open nothing are omitted. */
  openNameMenu(event: MouseEvent, row: ParallelPropertyResult, menu: NzDropdownMenuComponent): void {
    event.preventDefault();
    this.menuRow.set(row);
    this.contextMenu.create(event, menu);
  }

  onNameMenu(key: 'copy' | 'source' | 'cex' | 'schematic', event: MouseEvent): void {
    // Without this the click also reaches the row beneath, re-selecting it.
    event.stopPropagation();
    this.contextMenu.close();
    const row = this.menuRow();
    if (!row) return;
    if (key === 'copy') void this.actions.copyName(row.name);
    else if (key === 'source') void this.actions.goToSource(row);
    else if (key === 'cex') this.actions.openCex(row);
    else this.actions.openRtlLogic(row.name, row.definition);
  }

  /** Double-click shortcut for "Go to Source Code", inert wherever that entry is absent. */
  nameDoubleClick(event: MouseEvent, row: ParallelPropertyResult): void {
    if (!this.actions.canGoToSource(row)) return;
    event.stopPropagation();
    void this.actions.goToSource(row);
  }

  /** Name cell label: a grouped child shows only its leaf; FCV reduces to the rule name. */
  nameLabel(row: PropertyRow): string {
    return row.displayName !== row.name ? row.displayName : this.actions.ruleName(row.name);
  }

  depthLabel(row: ParallelPropertyResult): string {
    return `${row.depth}${row.depthBounded ? ' (bounded)' : ''}`;
  }

  resizeKey(event: KeyboardEvent): void {
    let next: number;
    switch (event.key) {
      case 'ArrowLeft':
        next = this.width() + 20;
        break;
      case 'ArrowRight':
        next = this.width() - 20;
        break;
      case 'Home':
        next = MIN_WIDTH;
        break;
      case 'End':
        next = this.maxWidth();
        break;
      default:
        return;
    }
    event.preventDefault();
    this.chosenWidth.set(clampWidth(next, this.maxWidth()));
    savePropertyDetailWidth(this.width());
  }

  /** Pointer drag on the handle: wider to the left, saved once the drag ends. */
  startResize(event: PointerEvent): void {
    event.preventDefault();
    const startX = event.clientX;
    const startWidth = this.width();
    const maxWidth = computeMaxWidth();
    const previousSelect = document.body.style.userSelect;
    document.body.style.userSelect = 'none';
    const move = (moveEvent: PointerEvent) =>
      this.chosenWidth.set(clampWidth(startWidth + startX - moveEvent.clientX, maxWidth));
    const up = () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      document.body.style.userSelect = previousSelect;
      savePropertyDetailWidth(this.width());
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
  }
}
