import { ChangeDetectionStrategy, Component, computed, inject, input, output, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { NzButtonModule } from 'ng-zorro-antd/button';
import { NzCollapseModule } from 'ng-zorro-antd/collapse';
import { NzColorPickerModule } from 'ng-zorro-antd/color-picker';
import { NzEmptyModule } from 'ng-zorro-antd/empty';
import { NzIconModule } from 'ng-zorro-antd/icon';
import { NzInputModule } from 'ng-zorro-antd/input';
import { NzTableModule } from 'ng-zorro-antd/table';
import { formatFrequency, formatSimulationTime } from '@core/services/waveform/waveformTime';
import { ComparisonStateService } from '../../comparison-state.service';
import { ProtocolStateService } from '../../protocol-state.service';
import { ProtocolPanelComponent } from '../../protocol/protocol-panel/protocol-panel.component';
import { SnapshotStateService } from '../../snapshot-state.service';
import { WaveformStateService } from '../../waveform-state.service';
import { ComparisonPanelComponent } from '../comparison-panel/comparison-panel.component';
import { SnapshotPanelComponent } from '../snapshot-panel/snapshot-panel.component';

type InspectorTab = 'markers' | 'bookmarks' | 'comparison' | 'protocol' | 'snapshots';

/**
 * Measurement panel: marker pairs, bookmarks, comparison, protocol and
 * snapshots as an accordion (mirrors React's WaveformInspector).
 */
@Component({
  selector: 'app-waveform-inspector',
  imports: [
    FormsModule,
    NzButtonModule,
    NzCollapseModule,
    NzColorPickerModule,
    NzEmptyModule,
    NzIconModule,
    NzInputModule,
    NzTableModule,
    ComparisonPanelComponent,
    ProtocolPanelComponent,
    SnapshotPanelComponent,
  ],
  templateUrl: './waveform-inspector.component.html',
  styleUrl: './waveform-inspector.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class WaveformInspectorComponent {
  readonly state = inject(WaveformStateService);
  readonly comparison = inject(ComparisonStateService);
  readonly protocol = inject(ProtocolStateService);
  readonly snapshots = inject(SnapshotStateService);
  readonly canCapture = input(false);
  readonly capture = output<void>();
  readonly open = signal<readonly InspectorTab[]>(['markers']);
  readonly error = signal('');
  readonly markerRows = computed(() =>
    this.state.markerPairs().map((pair) => {
      const a = BigInt(pair.a);
      const b = pair.b === null ? null : BigInt(pair.b);
      const delta = b === null ? null : b > a ? b - a : a - b;
      const timescale = this.state.session()?.timescale ?? '1ns';
      return {
        ...pair,
        aLabel: formatSimulationTime(a, timescale),
        bLabel: b === null ? '—' : formatSimulationTime(b, timescale),
        delta: delta === null ? '—' : formatSimulationTime(delta, timescale),
        frequency: delta === null ? '—' : formatFrequency(delta, timescale),
      };
    }),
  );
  toggle(tab: InspectorTab, active: boolean): void {
    this.open.update((keys) => (active ? [...new Set([...keys, tab])] : keys.filter((key) => key !== tab)));
  }
  label(time: string): string {
    return formatSimulationTime(BigInt(time), this.state.session()?.timescale ?? '1ns');
  }
  clearMarkers(): void {
    this.state.markerPairs.set([]);
  }
  removeMarker(index: number): void {
    this.state.markerPairs.update((pairs) => pairs.filter((pair) => pair.index !== index));
  }
  addBookmark(): void {
    this.state.bookmark(`Bookmark ${this.state.bookmarks().length + 1}`);
  }
  jump(value: string | null): void {
    if (value !== null) this.state.goToTime(BigInt(value));
  }
}
