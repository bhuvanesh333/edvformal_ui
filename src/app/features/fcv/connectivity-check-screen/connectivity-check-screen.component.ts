import { NzAlertModule } from 'ng-zorro-antd/alert';
import { PanelComponent } from '@shared/components/panel/panel.component';
import { ReadoutHeaderComponent } from '@shared/components/readout-header/readout-header.component';
import { ScreenContainerComponent } from '@shared/components/screen-container/screen-container.component';
import { ChangeDetectionStrategy, Component, effect, inject, untracked } from '@angular/core';
import { WorkspaceStateService } from '@features/workspace/workspace-state.service';
import { ConnectivityRuleGridComponent } from '../connectivity-rule-grid/connectivity-rule-grid.component';
import { ConnectivityStateService } from '../connectivity-state.service';
import { exportConnectivityRules, importConnectivityRules } from '../connectivityRuleIO';
@Component({
  selector: 'app-connectivity-check-screen',
  standalone: true,
  imports: [
    NzAlertModule,
    PanelComponent,
    ReadoutHeaderComponent,
    ScreenContainerComponent,
    ConnectivityRuleGridComponent,
  ],
  templateUrl: './connectivity-check-screen.component.html',
  styleUrl: './connectivity-check-screen.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ConnectivityCheckScreenComponent {
  readonly state = inject(ConnectivityStateService);
  readonly workspace = inject(WorkspaceStateService);
  readonly exportRules = exportConnectivityRules;
  constructor() {
    effect(() => {
      const project = this.workspace.project();
      if (project) untracked(() => void this.state.connect(project.id));
    });
  }
  async import(event: Event) {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    if (!file) return;
    try {
      this.state.replace(await importConnectivityRules(file));
    } catch (error) {
      this.state.error.set(error instanceof Error ? error.message : 'Could not import connectivity rules.');
    }
    input.value = '';
  }
}
