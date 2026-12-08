import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { formatSimulationTime } from '@core/services/waveform/waveformTime';
import { ProtocolStateService } from '../../protocol-state.service';
import { NzAlertModule } from 'ng-zorro-antd/alert';
import { NzButtonModule } from 'ng-zorro-antd/button';
import { NzEmptyModule } from 'ng-zorro-antd/empty';
import { NzIconModule } from 'ng-zorro-antd/icon';
import { NzTagModule } from 'ng-zorro-antd/tag';
import { NzTooltipModule } from 'ng-zorro-antd/tooltip';

@Component({
  selector: 'app-protocol-panel',
  imports: [NzAlertModule, NzButtonModule, NzEmptyModule, NzIconModule, NzTagModule, NzTooltipModule],
  templateUrl: './protocol-panel.component.html',
  styleUrl: './protocol-panel.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ProtocolPanelComponent {
  readonly state = inject(ProtocolStateService);
  at(time: string): string {
    return formatSimulationTime(BigInt(time), this.state.waveform.session()?.timescale ?? '1ns');
  }
  jump(time: string | null): void {
    if (time !== null) this.state.waveform.goToTime(BigInt(time));
  }
  executableRules(schema: { rules?: readonly { check?: unknown }[] }): number {
    return (schema.rules ?? []).filter((rule) => rule.check).length;
  }
  tone(status: string): string {
    return status === 'pass' ? 'success' : status === 'fail' ? 'error' : 'default';
  }
  entries(values: Record<string, string>): readonly (readonly [string, string])[] {
    return Object.entries(values);
  }
  violationRules(violations: readonly { ruleId: string }[]): string {
    return violations.map((violation) => violation.ruleId).join(', ');
  }
  payload(values: Record<string, string>): string {
    return Object.entries(values)
      .map(([key, value]) => key + '=' + value)
      .join(', ');
  }
}
