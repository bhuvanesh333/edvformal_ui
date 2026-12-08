import { ChangeDetectionStrategy, Component, HostListener, inject } from '@angular/core';
import { NzAlertModule } from 'ng-zorro-antd/alert';
import { NzButtonModule } from 'ng-zorro-antd/button';
import { NzModalModule } from 'ng-zorro-antd/modal';
import { NzStepsModule } from 'ng-zorro-antd/steps';
import { ProtocolStateService, type ProtocolStep } from '../../protocol-state.service';
import { ProtocolLibraryStepComponent } from '../protocol-library-step/protocol-library-step.component';
import { ProtocolConfigureStepComponent } from '../protocol-configure-step/protocol-configure-step.component';
import { ProtocolMapStepComponent } from '../protocol-map-step/protocol-map-step.component';
@Component({
  selector: 'app-protocol-workspace',
  imports: [
    NzAlertModule,
    NzButtonModule,
    NzModalModule,
    NzStepsModule,
    ProtocolLibraryStepComponent,
    ProtocolConfigureStepComponent,
    ProtocolMapStepComponent,
  ],
  templateUrl: './protocol-workspace.component.html',
  styleUrl: './protocol-workspace.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ProtocolWorkspaceComponent {
  readonly state = inject(ProtocolStateService);
  readonly steps: readonly { id: ProtocolStep; label: string; description: string }[] = [
    { id: 'protocol', label: 'Protocol', description: 'choose, import or build' },
    { id: 'configure', label: 'Configure', description: 'parameters and timing' },
    { id: 'map', label: 'Map', description: 'bind VCD signals' },
  ];
  currentIndex(): number {
    return this.steps.findIndex((step) => step.id === this.state.step());
  }
  select(index: number): void {
    const step = this.steps[index];
    if (step && (step.id === 'protocol' || this.state.schema())) this.state.changeStep(step.id);
  }
  @HostListener('window:keydown.escape', ['$event']) escape(event: Event): void {
    event.preventDefault();
    this.state.workspaceOpen.set(false);
  }
}
