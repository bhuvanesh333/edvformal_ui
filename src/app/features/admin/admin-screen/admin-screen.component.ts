import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { NzSelectModule } from 'ng-zorro-antd/select';
import { NzSwitchModule } from 'ng-zorro-antd/switch';
import { ExplorerPreferencesService } from '@features/settings/explorer-preferences.service';
import { PanelComponent } from '@shared/components/panel/panel.component';
import { ReadoutHeaderComponent } from '@shared/components/readout-header/readout-header.component';
import { ScreenContainerComponent } from '@shared/components/screen-container/screen-container.component';
@Component({
  selector: 'app-admin-screen',
  standalone: true,
  imports: [
    FormsModule,
    NzSelectModule,
    NzSwitchModule,
    PanelComponent,
    ReadoutHeaderComponent,
    ScreenContainerComponent,
  ],
  templateUrl: './admin-screen.component.html',
  styleUrl: './admin-screen.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AdminScreenComponent {
  readonly state = inject(ExplorerPreferencesService);
}
