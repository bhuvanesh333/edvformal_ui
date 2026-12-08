import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';
import { FormsModule } from '@angular/forms';
import type { ProtocolParameterSpec, ProtocolParameterValue } from '@core/domain/models/protocol';
import { NzInputNumberModule } from 'ng-zorro-antd/input-number';
import { NzSelectModule } from 'ng-zorro-antd/select';
import { NzSwitchModule } from 'ng-zorro-antd/switch';

@Component({
  selector: 'app-protocol-value-field',
  imports: [FormsModule, NzInputNumberModule, NzSelectModule, NzSwitchModule],
  templateUrl: './protocol-value-field.component.html',
  styleUrl: './protocol-value-field.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ProtocolValueFieldComponent {
  readonly spec = input.required<ProtocolParameterSpec>();
  readonly value = input<ProtocolParameterValue>();
  readonly invalid = input(false);
  protected readonly inf = Infinity;
  readonly changed = output<ProtocolParameterValue>();
  change(value: ProtocolParameterValue | null): void {
    this.changed.emit(value === null ? '' : value);
  }
}
