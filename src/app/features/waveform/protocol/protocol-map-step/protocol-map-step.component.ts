import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { NzSelectModule } from 'ng-zorro-antd/select';
import { widthLabel } from '@core/domain/models/protocol';
import { rankedSignalOptions } from '@core/services/protocol/protocolAutoMap';
import { ProtocolStateService } from '../../protocol-state.service';
import { NzAlertModule } from 'ng-zorro-antd/alert';
import { NzButtonModule } from 'ng-zorro-antd/button';
import { NzEmptyModule } from 'ng-zorro-antd/empty';
import { NzInputNumberModule } from 'ng-zorro-antd/input-number';
import { NzTableModule } from 'ng-zorro-antd/table';
import { NzTagModule } from 'ng-zorro-antd/tag';

@Component({
  selector: 'app-protocol-map-step',
  imports: [
    FormsModule,
    NzAlertModule,
    NzButtonModule,
    NzEmptyModule,
    NzInputNumberModule,
    NzSelectModule,
    NzTableModule,
    NzTagModule,
  ],
  templateUrl: './protocol-map-step.component.html',
  styleUrl: './protocol-map-step.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ProtocolMapStepComponent {
  readonly state = inject(ProtocolStateService);
  readonly widthLabel = widthLabel;
  readonly rows = computed(() => {
    const signals = this.state.waveform.signals();
    const bindings = this.state.bindings();
    const issues = this.state.issues();
    return (this.state.schema()?.signals ?? []).map((spec) => ({
      spec,
      binding: bindings[spec.key] ?? {
        signalId: null,
        path: '',
        activeLevel: spec.activeLevel ?? 'high',
        width: typeof spec.width === 'number' ? spec.width : spec.width.default,
      },
      options: rankedSignalOptions(signals, typeof spec.width === 'number' ? spec.width : null, '').map(
        (option) => ({ value: option.signal.id, label: `${option.path} [${option.signal.width}]` }),
      ),
      widthRange: typeof spec.width === 'number' ? null : spec.width,
      issues: issues.filter((issue) => issue.key === spec.key),
    }));
  });
  readonly required = computed(
    () => (this.state.schema()?.signals ?? []).filter((spec) => spec.required).length,
  );
  readonly mapped = computed(
    () => Object.values(this.state.bindings()).filter((binding) => binding.signalId !== null).length,
  );
}
