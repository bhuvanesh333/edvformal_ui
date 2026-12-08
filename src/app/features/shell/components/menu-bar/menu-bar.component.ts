import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { NzDropDownModule } from 'ng-zorro-antd/dropdown';
import { NzIconModule } from 'ng-zorro-antd/icon';
import { NzMenuModule } from 'ng-zorro-antd/menu';
import { ShellStateService } from '@features/shell/shell-state.service';
import { CommandRunnerService } from '../../commands/command-runner.service';
import { findCommand } from '../../commands/commands';
import { MENU_BAR, type ShellToggleId } from '../../commands/menu-definitions';

/**
 * Desktop-style menu bar. Items resolve from the command registry; which menu
 * is open is controlled here so click opens, click again closes, and moving
 * along the bar with a menu open switches menus.
 */
@Component({
  selector: 'app-menu-bar',
  standalone: true,
  imports: [NzDropDownModule, NzIconModule, NzMenuModule],
  templateUrl: './menu-bar.component.html',
  styleUrl: './menu-bar.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class MenuBarComponent {
  readonly shell = inject(ShellStateService);
  private readonly runner = inject(CommandRunnerService);
  readonly menus = MENU_BAR;
  readonly openMenu = signal<string | null>(null);
  readonly find = findCommand;
  hover(key: string): void {
    this.openMenu.update((current) => (current === null ? current : key));
  }
  run(commandId: string): void {
    this.openMenu.set(null);
    this.runner.run(commandId);
  }
  isOn(id: ShellToggleId): boolean {
    switch (id) {
      case 'rail':
        return this.shell.railVisible();
      case 'status-bar':
        return this.shell.statusBarVisible();
      case 'app-tabs':
        return this.shell.appTabsVisible();
      case 'run-log':
        return this.shell.logVisible();
    }
  }
  toggle(id: ShellToggleId): void {
    this.openMenu.set(null);
    const target = {
      rail: this.shell.railVisible,
      'status-bar': this.shell.statusBarVisible,
      'app-tabs': this.shell.appTabsVisible,
      'run-log': this.shell.logVisible,
    }[id];
    target.update((value) => !value);
  }
}
