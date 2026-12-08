import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { ProtocolStateService } from '../../protocol-state.service';
import { ProtocolValueFieldComponent } from '../protocol-value-field/protocol-value-field.component';
import { NzAlertModule } from 'ng-zorro-antd/alert';
import { NzButtonModule } from 'ng-zorro-antd/button';
import { NzEmptyModule } from 'ng-zorro-antd/empty';
import { NzTagModule } from 'ng-zorro-antd/tag';

@Component({
  selector: 'app-protocol-configure-step',
  imports: [NzAlertModule, NzButtonModule, NzEmptyModule, NzTagModule, ProtocolValueFieldComponent],
  templateUrl: './protocol-configure-step.component.html',
  styleUrl: './protocol-configure-step.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ProtocolConfigureStepComponent {
  readonly state = inject(ProtocolStateService);
  readonly severityTone = { error: 'error', warning: 'warning', info: 'default' } as const;
  problems(scope: string, key: string): readonly string[] {
    return this.state
      .issues()
      .filter((issue) => issue.key === key && (issue as { scope?: string }).scope === scope)
      .map((issue) => issue.message);
  }
  invalid(key: string): boolean {
    return this.state.errors().some((issue) => issue.key === key);
  }
}
