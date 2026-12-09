import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { VerificationApp } from '@core/domain/enums';
import { NzMessageService } from 'ng-zorro-antd/message';
import { NzButtonModule } from 'ng-zorro-antd/button';
import { NzCardModule } from 'ng-zorro-antd/card';
import { NzIconModule } from 'ng-zorro-antd/icon';
import { BrandMarkComponent } from '@shared/components/brand-mark/brand-mark.component';
import { APP_MODE_PRESENTATION } from '@shared/constants';
import { WorkspaceStateService } from '@features/workspace/workspace-state.service';
import { ShellStateService } from '@features/shell/shell-state.service';
@Component({
  selector: 'app-app-mode-choice-overlay',
  standalone: true,
  imports: [NzButtonModule, NzCardModule, NzIconModule, BrandMarkComponent],
  templateUrl: './app-mode-choice-overlay.component.html',
  styleUrl: './app-mode-choice-overlay.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AppModeChoiceOverlayComponent {
  readonly shell = inject(ShellStateService);
  readonly workspace = inject(WorkspaceStateService);
  readonly presentation = APP_MODE_PRESENTATION;
  readonly appList = Object.values(VerificationApp);
  readonly selected = signal<VerificationApp>(this.shell.app());
  private readonly message = inject(NzMessageService);
  confirm(): void {
    const app = this.selected();
    this.shell.selectApp(app);
    this.message.success(`${this.presentation[app].name} is now this project's mode.`);
  }
}
