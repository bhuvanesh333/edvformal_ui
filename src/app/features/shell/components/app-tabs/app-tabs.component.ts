import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { VerificationApp } from '@core/domain/enums';
import { ShellStateService } from '@features/shell/shell-state.service';
import { WorkspaceStateService } from '@features/workspace/workspace-state.service';
import { APP_MODE_PRESENTATION } from '@shared/constants/appModePresentation';
import { NzBadgeModule } from 'ng-zorro-antd/badge';
import { NzIconModule } from 'ng-zorro-antd/icon';
import { NzMessageService } from 'ng-zorro-antd/message';
import { NzModalModule } from 'ng-zorro-antd/modal';
import { NzTabsModule, type NzTabsCanDeactivateFn } from 'ng-zorro-antd/tabs';
import { NzTooltipModule } from 'ng-zorro-antd/tooltip';

/**
 * Verification application selector — the app-mode switch (React `AppTabs`).
 *
 * Switching asks first. The apps share one design database, so no work is
 * lost, but a switch replaces the whole working set of screens and becomes the
 * project's default mode, which is too much to happen from a stray click on a
 * tab. Cancelling leaves the active tab exactly where it was.
 */
@Component({
  selector: 'app-app-tabs',
  standalone: true,
  imports: [NzBadgeModule, NzIconModule, NzModalModule, NzTabsModule, NzTooltipModule],
  templateUrl: './app-tabs.component.html',
  styleUrl: './app-tabs.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AppTabsComponent {
  readonly state = inject(ShellStateService);
  readonly workspace = inject(WorkspaceStateService);
  private readonly message = inject(NzMessageService);
  readonly apps = [VerificationApp.FPV, VerificationApp.FCV];
  readonly presentation = APP_MODE_PRESENTATION;
  /** The mode the operator clicked, awaiting confirmation. */
  readonly pendingApp = signal<VerificationApp | null>(null);
  readonly target = computed(() => {
    const app = this.pendingApp();
    return app ? APP_MODE_PRESENTATION[app] : null;
  });
  readonly current = computed(() => APP_MODE_PRESENTATION[this.state.app()]);
  private resolveSwitch: ((confirmed: boolean) => void) | null = null;

  selectedIndex(): number {
    return this.apps.indexOf(this.state.app());
  }

  /** Holds the tab change until the dialog is answered; "Stay here" vetoes it. */
  readonly canSwitch: NzTabsCanDeactivateFn = (_from, to) => {
    const app = this.apps[to];
    if (!app || app === this.state.app()) return true;
    this.resolveSwitch?.(false);
    this.pendingApp.set(app);
    return new Promise<boolean>((resolve) => (this.resolveSwitch = resolve));
  };

  confirmSwitch(): void {
    const app = this.pendingApp();
    if (!app) return;
    this.finish(true);
    this.state.selectApp(app);
    this.message.success(`Switched to ${APP_MODE_PRESENTATION[app].name}.`);
  }

  stay(): void {
    this.finish(false);
  }

  private finish(confirmed: boolean): void {
    this.resolveSwitch?.(confirmed);
    this.resolveSwitch = null;
    this.pendingApp.set(null);
  }
}
