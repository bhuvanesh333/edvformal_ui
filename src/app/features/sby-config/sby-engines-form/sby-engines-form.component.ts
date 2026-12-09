import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { NzAlertModule } from 'ng-zorro-antd/alert';
import { NzButtonModule } from 'ng-zorro-antd/button';
import { NzIconModule } from 'ng-zorro-antd/icon';
import { NzInputModule } from 'ng-zorro-antd/input';
import { NzSelectModule } from 'ng-zorro-antd/select';
import { SBY_ENGINE_CATALOG, SBY_ENGINE_TOOLS, type SbyEngineTool } from '@core/domain/models';
import { SbyStateService } from '../sby-state.service';

@Component({
  selector: 'app-sby-engines-form',
  imports: [FormsModule, NzAlertModule, NzButtonModule, NzIconModule, NzInputModule, NzSelectModule],
  templateUrl: './sby-engines-form.component.html',
  styleUrl: './sby-engines-form.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SbyEnginesFormComponent {
  readonly state = inject(SbyStateService);
  readonly tools = SBY_ENGINE_TOOLS.map((value) => ({ value, label: value }));
  solvers(tool: SbyEngineTool) {
    return SBY_ENGINE_CATALOG[tool].map((value) => ({ value, label: value }));
  }
}
