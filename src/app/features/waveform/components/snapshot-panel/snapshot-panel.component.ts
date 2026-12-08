import { ChangeDetectionStrategy, Component, inject, input, output } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { NzButtonModule } from 'ng-zorro-antd/button';
import { NzEmptyModule } from 'ng-zorro-antd/empty';
import { NzIconModule } from 'ng-zorro-antd/icon';
import { NzInputModule } from 'ng-zorro-antd/input';
import { NzTooltipModule } from 'ng-zorro-antd/tooltip';
import { formatSimulationTime } from '@core/services/waveform/waveformTime';
import { formatRelativeTime } from '@shared/utils/format';
import { SnapshotStateService } from '../../snapshot-state.service';
import { WaveformStateService } from '../../waveform-state.service';
@Component({
  selector: 'app-snapshot-panel',
  imports: [FormsModule, NzButtonModule, NzEmptyModule, NzIconModule, NzInputModule, NzTooltipModule],
  templateUrl: './snapshot-panel.component.html',
  styleUrl: './snapshot-panel.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SnapshotPanelComponent {
  readonly state = inject(SnapshotStateService);
  private readonly waveform = inject(WaveformStateService);
  readonly canCapture = input(false);
  readonly capture = output<void>();
  time(ticks: string | number | bigint): string {
    return formatSimulationTime(BigInt(ticks), this.waveform.session()?.timescale ?? '1ns');
  }
  relative(iso: string): string {
    return formatRelativeTime(iso);
  }
}
