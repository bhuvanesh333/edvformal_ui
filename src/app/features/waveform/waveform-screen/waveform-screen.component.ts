import { ChangeDetectionStrategy, Component, computed, inject, viewChild } from '@angular/core';
import { PanelComponent } from '@shared/components/panel/panel.component';
import {
  ReadoutHeaderComponent,
  type ReadoutMetric,
} from '@shared/components/readout-header/readout-header.component';
import { ScreenContainerComponent } from '@shared/components/screen-container/screen-container.component';
import { formatSimulationTime } from '@core/services/waveform/waveformTime';
import { NzAlertModule } from 'ng-zorro-antd/alert';
import { NzButtonModule } from 'ng-zorro-antd/button';
import { NzEmptyModule } from 'ng-zorro-antd/empty';
import { NzProgressModule } from 'ng-zorro-antd/progress';
import { NzSplitterModule } from 'ng-zorro-antd/splitter';
import { WaveformAnnotatorComponent } from '../annotator/waveform-annotator/waveform-annotator.component';
import { WaveformMinimapComponent } from '../components/waveform-minimap/waveform-minimap.component';
import type { AnnotationExport } from '@core/domain/models/annotation';
import { NzMessageService } from 'ng-zorro-antd/message';
import { SnapshotStateService } from '../snapshot-state.service';
import { ProtocolStateService } from '../protocol-state.service';
import { ProtocolWorkspaceComponent } from '../protocol/protocol-workspace/protocol-workspace.component';
import { RtlNavigationService } from '../rtl-navigation.service';
import { RtlOccurrencesModalComponent } from '../components/rtl-occurrences-modal/rtl-occurrences-modal.component';
import { GroupsPanelComponent } from '../components/groups-panel/groups-panel.component';
import { WaveformStateService } from '@features/waveform/waveform-state.service';
import { HierarchyPanelComponent } from '../components/hierarchy-panel/hierarchy-panel.component';
import { WaveListPanelComponent } from '../components/wave-list-panel/wave-list-panel.component';
import { WaveformCanvasComponent } from '../components/waveform-canvas/waveform-canvas.component';
import { WaveformInspectorComponent } from '../components/waveform-inspector/waveform-inspector.component';
import { WaveformToolbarComponent } from '../components/waveform-toolbar/waveform-toolbar.component';

@Component({
  selector: 'app-waveform-screen',
  standalone: true,
  imports: [
    NzAlertModule,
    NzButtonModule,
    NzEmptyModule,
    NzProgressModule,
    NzSplitterModule,
    PanelComponent,
    ReadoutHeaderComponent,
    ScreenContainerComponent,
    GroupsPanelComponent,
    WaveformAnnotatorComponent,
    WaveformMinimapComponent,
    ProtocolWorkspaceComponent,
    RtlOccurrencesModalComponent,
    WaveformToolbarComponent,
    HierarchyPanelComponent,
    WaveListPanelComponent,
    WaveformCanvasComponent,
    WaveformInspectorComponent,
  ],
  templateUrl: './waveform-screen.component.html',
  styleUrl: './waveform-screen.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class WaveformScreenComponent {
  readonly state = inject(WaveformStateService);
  readonly metrics = computed<readonly ReadoutMetric[]>(() => {
    const session = this.state.session();
    if (!session) return [];
    const cursor = this.state.cursor();
    return [
      { key: 'signals', label: 'signals', value: this.state.signals().length, tone: 'neutral' },
      { key: 'shown', label: 'on wave', value: this.state.tracks().length, tone: 'info' },
      {
        key: 'span',
        label: 'view',
        value: formatSimulationTime(this.state.end() - this.state.start(), session.timescale),
        tone: 'neutral',
      },
      {
        key: 'cursor',
        label: 'cursor',
        value: cursor === null ? '—' : formatSimulationTime(cursor, session.timescale),
        tone: 'info',
      },
    ];
  });
  readonly protocol = inject(ProtocolStateService);
  readonly rtl = inject(RtlNavigationService);
  readonly snapshots = inject(SnapshotStateService);
  private readonly message = inject(NzMessageService);
  readonly canvas = viewChild(WaveformCanvasComponent);
  readonly canCapture = computed(() =>
    Boolean(this.canvas()?.ready() && this.state.tracks().length && Object.keys(this.state.changes()).length),
  );
  capture(): void {
    this.snapshots.capture(this.canvas()?.capture() ?? null);
    if (!this.snapshots.error()) this.message.success('Captured the current view.');
  }
  saveAnnotation(result: AnnotationExport): void {
    this.snapshots.saveAnnotation(result);
    this.message.success('Saved the annotated capture.');
  }
}
