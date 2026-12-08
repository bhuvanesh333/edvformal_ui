import { inject, Injectable } from '@angular/core';
import { Router } from '@angular/router';
import { NzMessageService } from 'ng-zorro-antd/message';
import { screenPath } from '@config/screens';
import { EditorStateService } from '@features/editor/editor-state.service';
import { NewProjectStateService } from '@features/new-project/new-project-state.service';
import { PropertiesStateService } from '@features/properties/properties-state.service';
import { WorkspaceStateService } from '@features/workspace/workspace-state.service';
import { ShellStateService } from '../shell-state.service';
import { findCommand, type CommandContext } from './commands';

/** Builds the command context and runs commands by id. */
@Injectable({ providedIn: 'root' })
export class CommandRunnerService {
  private readonly router = inject(Router);
  private readonly shell = inject(ShellStateService);
  private readonly workspace = inject(WorkspaceStateService);
  private readonly editor = inject(EditorStateService);
  private readonly wizard = inject(NewProjectStateService);
  private readonly properties = inject(PropertiesStateService);
  private readonly message = inject(NzMessageService);

  private readonly context: CommandContext = {
    goToScreen: (id) => void this.router.navigateByUrl(screenPath(id)),
    openModal: (id) => this.shell.openModal.set(id),
    openPalette: () => this.shell.commandsVisible.set(true),
    openLauncher: () => this.workspace.closeWorkspace(),
    newProject: () => {
      this.wizard.reset();
      void this.router.navigateByUrl('/new');
    },
    saveAll: () => void this.editor.saveAll(),
    findInFiles: () => void this.router.navigateByUrl('/search'),
    clearSelection: () => this.properties.selected.set(null),
    selectApp: (app) => this.shell.selectApp(app),
    notify: {
      info: (text) => this.message.info(text),
      success: (text) => this.message.success(text),
      warning: (text) => this.message.warning(text),
    },
  };

  /** Executes by id; unknown ids are reported rather than silently ignored. */
  run(commandId: string): void {
    const command = findCommand(commandId);
    if (!command) {
      this.message.error(`Unknown command: ${commandId}`);
      return;
    }
    if (command.disabled) return;
    command.execute(this.context);
  }
}
