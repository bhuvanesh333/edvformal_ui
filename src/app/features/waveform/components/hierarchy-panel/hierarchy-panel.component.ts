import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { NzButtonModule } from 'ng-zorro-antd/button';
import { NzEmptyModule } from 'ng-zorro-antd/empty';
import { NzIconModule } from 'ng-zorro-antd/icon';
import { NzInputModule } from 'ng-zorro-antd/input';
import { qualifiedSignalPath, type VcdSignal } from '@core/domain/models/vcd';
import { preferVectorSignals, signalIdsInScope } from '@core/services/waveform/waveformHierarchy';
import { WaveformStateService } from '@features/waveform/waveform-state.service';
@Component({
  selector: 'app-hierarchy-panel',
  standalone: true,
  imports: [FormsModule, NzButtonModule, NzEmptyModule, NzIconModule, NzInputModule],
  templateUrl: './hierarchy-panel.component.html',
  styleUrl: './hierarchy-panel.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class HierarchyPanelComponent {
  readonly state = inject(WaveformStateService);
  readonly highlighted = computed(() => new Set(this.state.highlightedIds()));
  readonly count = computed(() => this.highlighted().size);
  readonly signalRows = computed(() => this.state.hierarchyRows().filter((row) => row.kind === 'signal'));
  readonly browsableCount = computed(() => preferVectorSignals(this.state.signals()).length);
  path(signal: VcdSignal): string {
    return qualifiedSignalPath(signal);
  }
  private orderedHighlighted(): number[] {
    const highlighted = this.highlighted();
    return this.signalRows()
      .map((row) => row.signal!.id)
      .filter((id) => highlighted.has(id));
  }
  select(id: number, event: MouseEvent): void {
    const ids = this.signalRows().map((row) => row.signal!.id);
    const index = ids.indexOf(id);
    const highlighted = this.highlighted();
    if (event.shiftKey && highlighted.size > 0) {
      const anchor = ids.findIndex((value) => highlighted.has(value));
      if (anchor >= 0) {
        const [from, to] = anchor < index ? [anchor, index] : [index, anchor];
        this.state.highlightedIds.set(ids.slice(from, to + 1));
        return;
      }
    }
    if (event.ctrlKey || event.metaKey) {
      this.state.highlight(id, true);
      return;
    }
    this.state.highlight(id);
  }
  addHighlighted(): void {
    const ids = this.orderedHighlighted();
    if (ids.length) this.state.addSignals(ids);
  }
  addScope(scopeKey: string): void {
    this.state.addSignals(signalIdsInScope(this.state.filteredSignals(), scopeKey));
  }
  groupHighlighted(): void {
    if (this.highlighted().size) this.state.createGroup();
  }
  drag(event: DragEvent, id: number): void {
    event.dataTransfer?.setData('application/x-edv-signal-ids', String(id));
    if (event.dataTransfer) event.dataTransfer.effectAllowed = 'copy';
  }
}
