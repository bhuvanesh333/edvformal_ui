import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { WaveformStateService } from '@features/waveform/waveform-state.service';
import { formatSimulationTime, parseSimulationTime } from '@core/services/waveform/waveformTime';
import { NzButtonModule } from 'ng-zorro-antd/button';
import { NzDividerModule } from 'ng-zorro-antd/divider';
import { NzIconModule } from 'ng-zorro-antd/icon';
import { NzInputModule } from 'ng-zorro-antd/input';
import { NzSelectModule } from 'ng-zorro-antd/select';
import { NzTooltipModule } from 'ng-zorro-antd/tooltip';

@Component({
  selector: 'app-waveform-toolbar',
  standalone: true,
  imports: [
    FormsModule,
    NzButtonModule,
    NzDividerModule,
    NzIconModule,
    NzInputModule,
    NzSelectModule,
    NzTooltipModule,
  ],
  templateUrl: './waveform-toolbar.component.html',
  styleUrl: './waveform-toolbar.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class WaveformToolbarComponent {
  readonly state = inject(WaveformStateService);
  time = '';
  go(): void {
    const session = this.state.session();
    if (!session || !this.time.trim()) return;
    const parsed = parseSimulationTime(this.time, session.timescale);
    if (!parsed) {
      this.state.navigationStatus.set(`Could not read "${this.time}" as a time.`);
      return;
    }
    this.state.goToTime(parsed.ticks);
    const label = formatSimulationTime(parsed.ticks, session.timescale);
    this.state.navigationStatus.set(parsed.rounded ? `Rounded to ${label}.` : `Moved to ${label}.`);
  }
  open(event: Event) {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    if (file) void this.state.open({ kind: 'file', file });
    input.value = '';
  }
  bookmark() {
    const label = window.prompt('Bookmark label', 'Bookmark');
    if (label?.trim()) this.state.bookmark(label.trim());
  }
}
