import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { NzAlertModule } from 'ng-zorro-antd/alert';
import { NzButtonModule } from 'ng-zorro-antd/button';
import { NzEmptyModule } from 'ng-zorro-antd/empty';
import { NzIconModule } from 'ng-zorro-antd/icon';
import { NzInputNumberModule } from 'ng-zorro-antd/input-number';
import { NzSelectModule } from 'ng-zorro-antd/select';
import { NzSwitchModule } from 'ng-zorro-antd/switch';
import { NzTableModule } from 'ng-zorro-antd/table';
import { NzTagModule } from 'ng-zorro-antd/tag';
import { NzTooltipModule } from 'ng-zorro-antd/tooltip';
import {
  qualifiedSignalPath,
  type VcdComparisonOperator,
  type VcdComparisonUnknownPolicy,
} from '@core/domain/models/vcd';
import { hotMismatchBits, mismatchPercent } from '@core/services/waveform/waveformComparison';
import { ComparisonStateService } from '../../comparison-state.service';

@Component({
  selector: 'app-comparison-panel',
  imports: [
    FormsModule,
    NzAlertModule,
    NzButtonModule,
    NzEmptyModule,
    NzIconModule,
    NzInputNumberModule,
    NzSelectModule,
    NzSwitchModule,
    NzTableModule,
    NzTagModule,
    NzTooltipModule,
  ],
  templateUrl: './comparison-panel.component.html',
  styleUrl: './comparison-panel.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ComparisonPanelComponent {
  readonly state = inject(ComparisonStateService);
  readonly path = qualifiedSignalPath;
  readonly left = signal('');
  readonly right = signal('');
  operation: VcdComparisonOperator = 'equal';
  policy: VcdComparisonUnknownPolicy = 'strict';
  offset = 0;
  readonly mask = signal('');
  readonly rows = computed(() =>
    this.state.rules().map((rule) => {
      const summary = this.state.results()[rule.id]?.summary;
      return { rule, summary, mismatch: mismatchPercent(summary), hotBits: hotMismatchBits(summary) };
    }),
  );
  open(event: Event): void {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    if (file) void this.state.openReference({ kind: 'file', file });
    input.value = '';
  }
  add(): void {
    this.state.addRule({
      name: `${this.left()} ↔ ${this.right()}`,
      leftSignalPath: this.left(),
      rightSignalPath: this.right(),
      rightSource: this.state.reference() ? 'reference' : 'primary',
      operation: this.operation,
      unknownPolicy: this.policy,
      rightOffset: this.offset,
      mask: this.mask(),
    });
  }
  autoMap(): void {
    this.state.autoMap({ operation: this.operation, unknownPolicy: this.policy, rightOffset: this.offset });
  }
  jump(time: string | null | undefined): void {
    if (time !== null && time !== undefined) this.state.waveform.goToTime(BigInt(time));
  }
}
