import { inject, Injectable } from '@angular/core';
import { Router } from '@angular/router';
import { NzMessageService } from 'ng-zorro-antd/message';
import { screenPath } from '@config/screens';
import { EditorStateService } from '@features/editor/editor-state.service';
import { NewProjectStateService } from '@features/new-project/new-project-state.service';
import { PropertiesStateService } from '@features/properties/properties-state.service';
import { SbyStateService } from '@features/sby-config/sby-state.service';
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
  private readonly sby = inject(SbyStateService);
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
    saveAll: () => void this.saveAll(),
    findInFiles: () => this.shell.openModal.set('find-in-files'),
    clearSelection: () => this.properties.selected.set(null),
    resetSbyConfig: () => this.sby.reset(),
    selectApp: (app) => this.shell.selectApp(app),
    notify: {
      info: (text) => this.message.info(text),
      success: (text) => this.message.success(text),
      warning: (text) => this.message.warning(text),
    },
  };

  /** Saves every dirty editor document and reports the outcome (mirrors React's `saveAllDirtyFiles`). */
  async saveAll(): Promise<void> {
    const dirty = this.editor.dirtyDocuments();
    if (dirty.length === 0) {
      this.message.info('No unsaved changes');
      return;
    }
    if (!this.workspace.project()) {
      this.message.warning('No project is open to save into.');
      return;
    }
    const results = await this.editor.saveAll();
    const failed = dirty.filter((_, index) => !results[index]?.ok);
    const saved = dirty.length - failed.length;
    if (failed.length === 0) {
      this.message.success(`Saved ${saved} ${saved === 1 ? 'file' : 'files'}`);
    } else {
      const names = failed.map((document) => document.path.slice(document.path.lastIndexOf('/') + 1));
      this.message.error(`Saved ${saved}, could not save: ${names.join(', ')}`);
    }
  }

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
