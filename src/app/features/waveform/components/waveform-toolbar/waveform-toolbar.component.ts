import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { WaveformStateService } from '@features/waveform/waveform-state.service';
import { parseSimulationTime } from '@core/services/waveform/waveformTime';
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
  readonly timeError = signal('');
  go(): void {
    const parsed = parseSimulationTime(this.time, this.state.session()?.timescale ?? '1ns');
    if (!parsed) {
      this.timeError.set('Enter a simulation time, such as 100 or 100ns.');
      return;
    }
    this.timeError.set(parsed.rounded ? 'Time rounded to the nearest trace tick.' : '');
    this.state.goToTime(parsed.ticks);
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
