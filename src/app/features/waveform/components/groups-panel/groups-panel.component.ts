import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { NzAlertModule } from 'ng-zorro-antd/alert';
import { NzButtonModule } from 'ng-zorro-antd/button';
import { NzColorPickerModule } from 'ng-zorro-antd/color-picker';
import { NzEmptyModule } from 'ng-zorro-antd/empty';
import { NzIconModule } from 'ng-zorro-antd/icon';
import { NzInputModule } from 'ng-zorro-antd/input';
import { NzTooltipModule } from 'ng-zorro-antd/tooltip';
import type { SignalGroup } from '@core/domain/models/waveform';
import { WaveformStateService } from '../../waveform-state.service';

const GROUP_DRAG = 'application/x-edv-group-id';
const SIGNAL_DRAG = 'application/x-edv-signal-ids';

@Component({
  selector: 'app-groups-panel',
  imports: [
    FormsModule,
    NzAlertModule,
    NzButtonModule,
    NzColorPickerModule,
    NzEmptyModule,
    NzIconModule,
    NzInputModule,
    NzTooltipModule,
  ],
  templateUrl: './groups-panel.component.html',
  styleUrl: './groups-panel.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class GroupsPanelComponent {
  readonly state = inject(WaveformStateService);
  readonly editingId = signal<string | null>(null);
  name = '';
  rename(group: SignalGroup): void {
    this.name = group.name;
    this.editingId.set(group.id);
  }
  commit(): void {
    const id = this.editingId();
    if (!id) return;
    this.state.renameGroup(id, this.name);
    if (!this.state.groupError()) this.editingId.set(null);
  }
  signalName(id: number): string {
    return this.state.signals().find((signal) => signal.id === id)?.name ?? `#${id}`;
  }
  drag(event: DragEvent, id: string): void {
    event.dataTransfer?.setData(GROUP_DRAG, id);
    if (event.dataTransfer) event.dataTransfer.effectAllowed = 'move';
  }
  over(event: DragEvent): void {
    const types = event.dataTransfer?.types ?? [];
    if (types.includes(GROUP_DRAG) || types.includes(SIGNAL_DRAG)) event.preventDefault();
  }
  drop(event: DragEvent, parentId: string | null): void {
    event.preventDefault();
    event.stopPropagation();
    const group = event.dataTransfer?.getData(GROUP_DRAG);
    if (group) {
      this.state.reparentGroup(group, parentId);
      return;
    }
    const signals = event.dataTransfer?.getData(SIGNAL_DRAG);
    if (signals && parentId)
      this.state.addToGroup(parentId, signals.split(',').map(Number).filter(Number.isFinite));
  }
}
