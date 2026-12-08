import { ChangeDetectionStrategy, Component, computed, HostListener, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { NzInputModule } from 'ng-zorro-antd/input';
import { NzModalModule } from 'ng-zorro-antd/modal';
import { NzTagModule } from 'ng-zorro-antd/tag';
import { CommandRunnerService } from '../../commands/command-runner.service';
import { filterCommands, findCommand, type Command } from '../../commands/commands';
import { ShellStateService } from '@features/shell/shell-state.service';
@Component({
  selector: 'app-command-palette',
  standalone: true,
  imports: [FormsModule, NzInputModule, NzModalModule, NzTagModule],
  templateUrl: './command-palette.component.html',
  styleUrl: './command-palette.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class CommandPaletteComponent {
  readonly shell = inject(ShellStateService);
  private readonly runner = inject(CommandRunnerService);
  readonly query = signal('');
  readonly commands = computed<readonly Command[]>(() => filterCommands(this.query()));
  readonly active = signal(0);
  readonly highlighted = computed(() => Math.min(this.active(), Math.max(0, this.commands().length - 1)));
  close() {
    this.shell.commandsVisible.set(false);
  }
  focusInput() {
    queueMicrotask(() => document.querySelector<HTMLInputElement>('.command-palette-input')?.focus());
  }
  onQuery(value: string) {
    this.query.set(value);
    this.active.set(0);
  }
  onKeydown(event: KeyboardEvent) {
    const last = this.commands().length - 1;
    if (event.key === 'ArrowDown') {
      event.preventDefault();
      this.active.set(Math.min(last, this.highlighted() + 1));
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      this.active.set(Math.max(0, this.highlighted() - 1));
    } else if (event.key === 'Enter') {
      event.preventDefault();
      const command = this.commands()[this.highlighted()];
      if (command) this.go(command.id);
    }
  }
  go(commandId: string) {
    this.shell.commandsVisible.set(false);
    if (findCommand(commandId)) this.runner.run(commandId);
  }
  @HostListener('window:keydown', ['$event']) keydown(event: KeyboardEvent) {
    if (event.key === 'Escape') this.shell.commandsVisible.set(false);
  }
}
