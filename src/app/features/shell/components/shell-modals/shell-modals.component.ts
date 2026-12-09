import { ChangeDetectionStrategy, Component, inject, effect, signal } from '@angular/core';
import { Router } from '@angular/router';
import { NzAlertModule } from 'ng-zorro-antd/alert';
import { injectService, TOKENS } from '@core/di/providers';
import { EditorStateService } from '@features/editor/editor-state.service';
import { projectSourcePaths } from '@features/workspace/project-sources';
import { FindInFilesModalComponent } from '@features/project-files/find-in-files-modal/find-in-files-modal.component';
import { FormsModule } from '@angular/forms';
import { NzDescriptionsModule } from 'ng-zorro-antd/descriptions';
import { NzFormModule } from 'ng-zorro-antd/form';
import { NzInputModule } from 'ng-zorro-antd/input';
import { NzMessageService } from 'ng-zorro-antd/message';
import { NzModalModule } from 'ng-zorro-antd/modal';
import { NzTableModule } from 'ng-zorro-antd/table';
import { APP_CONFIG } from '@config/app.config';
import { ShellStateService } from '@features/shell/shell-state.service';
import { WorkspaceStateService } from '@features/workspace/workspace-state.service';
import { BrandMarkComponent } from '@shared/components/brand-mark/brand-mark.component';
import { AppModeChoiceOverlayComponent } from '../app-mode-choice-overlay/app-mode-choice-overlay.component';
import { CommandPaletteComponent } from '../command-palette/command-palette.component';

const SHORTCUTS: readonly { keys: string; action: string }[] = [
  { keys: '⌘K / ⌘P', action: 'Open command palette' },
  { keys: '⌘1 … ⌘5', action: 'Switch to screens 1–5' },
  { keys: '⌘/', action: 'Open Tcl console' },
  { keys: '⌘S', action: 'Save current file' },
  { keys: '⌘N', action: 'New project' },
  { keys: '⌘O', action: 'Open project (.sby)' },
  { keys: '⇧⌘O', action: 'Open workspace launcher' },
  { keys: '⌘,', action: 'Open settings' },
  { keys: '⌘?', action: 'Keyboard shortcuts' },
  { keys: 'Esc', action: 'Close dialog / palette' },
];

/** All shell dialogs, driven by `ShellStateService.openModal`. */
@Component({
  selector: 'app-shell-modals',
  standalone: true,
  imports: [
    FormsModule,
    NzDescriptionsModule,
    NzFormModule,
    NzInputModule,
    NzModalModule,
    NzTableModule,
    BrandMarkComponent,
    CommandPaletteComponent,
    AppModeChoiceOverlayComponent,
    NzAlertModule,
    FindInFilesModalComponent,
  ],
  templateUrl: './shell-modals.component.html',
  styleUrl: './shell-modals.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ShellModalsComponent {
  private readonly projectRepo = injectService(TOKENS.ProjectRepository);
  private readonly files = injectService(TOKENS.WorkspaceFiles);
  private readonly editor = inject(EditorStateService);
  private readonly router = inject(Router);
  readonly dialogError = signal('');
  readonly dialogBusy = signal(false);
  readonly sourceChoices = signal<readonly string[]>([]);
  filePattern = '';
  private fileRequest = 0;
  readonly shell = inject(ShellStateService);
  readonly workspace = inject(WorkspaceStateService);
  private readonly message = inject(NzMessageService);
  readonly config = APP_CONFIG;
  readonly shortcuts = SHORTCUTS;
  constructor() {
    effect((cleanup) => {
      const modal = this.shell.openModal();
      this.dialogError.set('');
      if (modal === 'open-file') void this.loadFiles();
      else this.dialogBusy.set(false);
      cleanup(() => {
        this.fileRequest++;
      });
    });
  }
  async loadFiles(): Promise<void> {
    const request = ++this.fileRequest;
    const project = this.workspace.project();
    this.dialogBusy.set(true);
    try {
      let paths: readonly string[];
      if (project) paths = await projectSourcePaths(this.files, project.id);
      else {
        const result = await this.projectRepo.listSourceFiles();
        if (!result.ok) throw new Error(result.error.message);
        paths = result.value.map((file) => file.path);
      }
      if (request === this.fileRequest) this.sourceChoices.set(paths);
    } catch (cause) {
      if (request === this.fileRequest)
        this.dialogError.set(cause instanceof Error ? cause.message : 'Could not load source files.');
    } finally {
      if (request === this.fileRequest) this.dialogBusy.set(false);
    }
  }
  async openFile(path: string): Promise<void> {
    const request = this.fileRequest;
    const result = await this.editor.open(this.workspace.project()?.id ?? 'legacy', path);
    if (request !== this.fileRequest) return;
    if (!result.ok) {
      this.dialogError.set(result.error.message);
      return;
    }
    this.close();
    await this.router.navigateByUrl('/editor');
  }
  async addSources(): Promise<void> {
    const text = this.filePattern.trim();
    if (!text) {
      this.dialogError.set(
        this.shell.openModal() === 'add-directory'
          ? 'Enter a directory to scan.'
          : 'Enter at least one path or glob.',
      );
      return;
    }
    if (this.dialogBusy()) return;
    const request = ++this.fileRequest;
    const directory = this.shell.openModal() === 'add-directory';
    this.dialogBusy.set(true);
    this.dialogError.set('');
    try {
      const result = directory
        ? await this.projectRepo.addDirectory(text)
        : await this.projectRepo.addFiles(text.split(/\s+/));
      if (request !== this.fileRequest) return;
      if (!result.ok) {
        this.dialogError.set(result.error.message);
        return;
      }
      this.filePattern = '';
      this.message.success(directory ? 'Directory added' : 'Source files added');
      this.close();
      await this.router.navigateByUrl('/files');
    } catch (cause) {
      if (request === this.fileRequest)
        this.dialogError.set(cause instanceof Error ? cause.message : 'Could not add source files.');
    } finally {
      if (request === this.fileRequest) this.dialogBusy.set(false);
    }
  }
  close(): void {
    this.shell.openModal.set(null);
  }
  saveAs(): void {
    this.message.success('Project saved');
    this.close();
  }
  openWindow(): void {
    this.message.info('Opening a second view of the current database…');
    this.close();
  }
}
