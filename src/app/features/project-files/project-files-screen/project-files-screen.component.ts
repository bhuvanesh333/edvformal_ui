import { NzAlertModule } from 'ng-zorro-antd/alert';
import { NzButtonModule } from 'ng-zorro-antd/button';
import { NzIconModule } from 'ng-zorro-antd/icon';
import { NzSplitterModule } from 'ng-zorro-antd/splitter';
import { NzTooltipModule } from 'ng-zorro-antd/tooltip';
import { PanelComponent } from '@shared/components/panel/panel.component';
import { ScreenContainerComponent } from '@shared/components/screen-container/screen-container.component';
import { NzMessageService } from 'ng-zorro-antd/message';
import { NzModalModule, NzModalService } from 'ng-zorro-antd/modal';
import { isProtectedPath, type TreeAction } from '../workspace-file-tree/workspace-file-tree.component';
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  ElementRef,
  DestroyRef,
  effect,
  untracked,
  inject,
  signal,
  viewChild,
} from '@angular/core';
import type { WorkspaceFileNode } from '@core/domain/models';
import { EditorStateService } from '@features/editor/editor-state.service';
import { ExplorerPreferencesService } from '@features/settings/explorer-preferences.service';
import { WorkspaceStateService } from '@features/workspace/workspace-state.service';
import {
  FileNamePromptModalComponent,
  type FileNamePromptState,
} from '../file-name-prompt-modal/file-name-prompt-modal.component';

/** The Explorer's own cap — matches the server's `MAX_UPLOAD_BYTES`. */
const MAX_UPLOAD_BYTES = 50 * 1024 * 1024;
const parentOf = (path: string): string => (path.includes('/') ? path.slice(0, path.lastIndexOf('/')) : '');
const nameOf = (path: string): string => path.slice(path.lastIndexOf('/') + 1);
const joinPath = (dir: string, name: string): string => (dir ? `${dir}/${name}` : name);
import { ProjectFilesStateService } from '../project-files-state.service';
import { WorkspaceEditorPaneComponent } from '../workspace-editor-pane/workspace-editor-pane.component';
import { WorkspaceFileTreeComponent } from '../workspace-file-tree/workspace-file-tree.component';
@Component({
  selector: 'app-project-files-screen',
  standalone: true,
  imports: [
    NzAlertModule,
    NzButtonModule,
    NzIconModule,
    NzModalModule,
    NzSplitterModule,
    NzTooltipModule,
    PanelComponent,
    ScreenContainerComponent,
    WorkspaceFileTreeComponent,
    WorkspaceEditorPaneComponent,
    FileNamePromptModalComponent,
  ],
  templateUrl: './project-files-screen.component.html',
  styleUrl: './project-files-screen.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ProjectFilesScreenComponent {
  readonly preferences = inject(ExplorerPreferencesService);
  readonly files = inject(ProjectFilesStateService);
  readonly workspace = inject(WorkspaceStateService);
  readonly editor = inject(EditorStateService);
  readonly directory = signal('');
  readonly fullscreen = signal(false);
  private readonly uploadInput = viewChild.required<ElementRef<HTMLInputElement>>('uploadInput');
  /** What's cut or copied, waiting for a "Paste" (React `Clipboard`). */
  readonly clipboard = signal<{ path: string; isDirectory: boolean; mode: 'cut' | 'copy' } | null>(null);
  readonly prompt = signal<FileNamePromptState | null>(null);
  readonly actionError = signal('');
  readonly selectedNode = signal<WorkspaceFileNode | null>(null);
  readonly actionBusy = signal(false);
  private readonly message = inject(NzMessageService);
  private readonly modal = inject(NzModalService);
  private generation = 0;
  constructor() {
    effect(() => {
      this.workspace.project()?.id;
      untracked(() => {
        this.generation++;
        this.clipboard.set(null);
        this.selectedNode.set(null);
        this.directory.set('');
        this.prompt.set(null);
        this.actionBusy.set(false);
        this.actionError.set('');
      });
    });
    inject(DestroyRef).onDestroy(() => this.generation++);
  }

  onAction(event: { action: TreeAction; node: WorkspaceFileNode | null }): void {
    const { action, node } = event;
    const target = node ?? this.selectedNode();
    const dir = target ? (target.isDirectory ? target.path : parentOf(target.path)) : '';
    switch (action) {
      case 'new-file':
      case 'new-folder':
        this.prompt.set({ mode: action, targetDir: dir });
        break;
      case 'import':
        this.directory.set(dir);
        this.uploadInput().nativeElement.click();
        break;
      case 'rename':
        if (node)
          this.prompt.set({
            mode: 'rename',
            targetDir: parentOf(node.path),
            path: node.path,
            initialName: node.name,
          });
        break;
      case 'cut':
      case 'copy':
        if (node) this.clipboard.set({ path: node.path, isDirectory: node.isDirectory, mode: action });
        break;
      case 'paste':
        void this.paste(dir);
        break;
      case 'delete':
        if (node) this.confirmDelete(node);
        break;
      case 'refresh':
        void this.reloadOpenDirectories();
        break;
    }
  }
  readonly tableVisible = signal(false);
  readonly entries = computed(() =>
    (this.files.directories().get(this.directory())?.entries ?? []).filter((node) =>
      this.preferences.visible(node.path),
    ),
  );
  async open(node: WorkspaceFileNode) {
    this.selectedNode.set(node);
    if (node.isDirectory) {
      this.directory.set(node.path);
      await this.files.loadDirectory(node.path);
    } else {
      const project = this.workspace.project();
      if (project) {
        await this.editor.open(project.id, node.path);
        this.tableVisible.set(false);
      }
    }
  }
  selectDirectory(path: string) {
    this.directory.set(path);
    void this.files.loadDirectory(path);
  }
  /** Re-lists every directory currently shown, so the tree reflects a change wherever it landed. */
  private async reloadOpenDirectories(): Promise<void> {
    await Promise.all([...this.files.directories().keys()].map((path) => this.files.loadDirectory(path)));
  }
  /** New file / new folder / rename — `name` is already validated by the prompt. */
  async submitPrompt(name: string): Promise<void> {
    const project = this.workspace.project();
    const prompt = this.prompt();
    if (!project || !prompt || this.actionBusy()) return;
    this.actionBusy.set(true);
    try {
      const path = joinPath(prompt.targetDir, name);
      if (prompt.mode === 'rename') {
        const result = await this.files.port.moveEntry(project.id, prompt.path ?? '', path);
        if (!result.ok) {
          this.message.error(`Could not rename — '${name}' may already exist.`);
          return;
        }
        this.editor.relocate(project.id, prompt.path ?? '', path);
        this.message.success(`Renamed to '${name}'`);
      } else {
        const result = await this.files.port.createEntry(project.id, path, {
          isDirectory: prompt.mode === 'new-folder',
          content: '',
        });
        if (!result.ok) {
          this.message.error(`Could not create '${name}' — it may already exist.`);
          return;
        }
        this.message.success(`Created '${name}'`);
        if (!result.value.isDirectory) await this.open(result.value);
      }
      this.prompt.set(null);
      await this.reloadOpenDirectories();
    } finally {
      this.actionBusy.set(false);
    }
  }
  /** Drag-and-drop move of a tree node into `destDir`. */
  async moveNode(node: WorkspaceFileNode, destDir: string): Promise<void> {
    const project = this.workspace.project();
    if (!project || this.actionBusy()) return;
    if (destDir === node.path || destDir.startsWith(node.path + '/')) {
      this.message.error("Can't move a folder into itself.");
      return;
    }
    const newPath = joinPath(destDir, node.name);
    if (newPath === node.path) return;
    const generation = this.generation;
    this.actionBusy.set(true);
    try {
      const result = await this.files.port.moveEntry(project.id, node.path, newPath);
      if (generation !== this.generation || this.workspace.project()?.id !== project.id) return;
      if (!result.ok) {
        this.message.error(`Could not move '${node.name}' — it may already exist there.`);
        return;
      }
      this.editor.relocate(project.id, node.path, newPath);
      this.message.success(`Moved '${node.name}'`);
      const paths = new Set([...this.files.directories().keys(), destDir, parentOf(node.path)]);
      await Promise.all([...paths].map((path) => this.files.loadDirectory(path)));
    } finally {
      if (generation === this.generation) this.actionBusy.set(false);
    }
  }
  async paste(targetDir: string): Promise<void> {
    const project = this.workspace.project();
    const clipboard = this.clipboard();
    if (!project || !clipboard || this.actionBusy()) return;
    const name = nameOf(clipboard.path);
    const newPath = joinPath(targetDir, name);
    if (newPath === clipboard.path) {
      this.message.error('Select a different folder to paste this entry.');
      return;
    }
    if (
      clipboard.isDirectory &&
      (targetDir === clipboard.path || targetDir.startsWith(clipboard.path + '/'))
    ) {
      this.message.error('Cannot paste a folder into itself.');
      return;
    }
    const generation = this.generation;
    this.actionBusy.set(true);
    this.actionError.set('');
    try {
      const result =
        clipboard.mode === 'cut'
          ? await this.files.port.moveEntry(project.id, clipboard.path, newPath)
          : await this.files.port.copyEntry(project.id, clipboard.path, newPath);
      if (generation !== this.generation || this.workspace.project()?.id !== project.id) return;
      if (!result.ok) {
        const message = result.error.message || `Could not paste '${name}'.`;
        this.actionError.set(message);
        this.message.error(message);
        return;
      }
      if (clipboard.mode === 'cut') {
        this.editor.relocate(project.id, clipboard.path, newPath);
        if (this.clipboard() === clipboard) this.clipboard.set(null);
      }
      this.message.success(clipboard.mode === 'cut' ? 'Moved' : 'Copied');
      // Refresh both parents even when the destination folder was previously collapsed.
      const paths = new Set([...this.files.directories().keys(), targetDir, parentOf(clipboard.path)]);
      await Promise.all([...paths].map((path) => this.files.loadDirectory(path)));
    } catch (cause) {
      if (generation === this.generation) {
        const message = cause instanceof Error ? cause.message : 'Could not paste the entry.';
        this.actionError.set(message);
        this.message.error(message);
      }
    } finally {
      if (generation === this.generation) this.actionBusy.set(false);
    }
  }
  confirmDelete(node: WorkspaceFileNode): void {
    if (isProtectedPath(node.path)) {
      this.message.error(`'${node.name}' is required by the run flow and cannot be deleted.`);
      return;
    }
    this.modal.confirm({
      nzTitle: `Delete '${node.name}'?`,
      nzContent: node.isDirectory
        ? 'This deletes the folder and everything inside it. This cannot be undone.'
        : 'This cannot be undone.',
      nzOkText: 'Delete',
      nzOkDanger: true,
      nzOnOk: () => this.remove(node),
    });
  }
  private async remove(node: WorkspaceFileNode): Promise<void> {
    const project = this.workspace.project();
    if (!project) return;
    const result = await this.files.port.deleteEntry(project.id, node.path);
    if (!result.ok) {
      this.message.error('Could not delete — the entry may no longer exist.');
      return;
    }
    this.message.success(`Deleted '${node.name}'`);
    // Close any tab on the deleted path (or, for a folder, nested under it).
    this.editor.discardUnder(project.id, node.path);
    if (this.selectedNode()?.path === node.path) this.selectedNode.set(null);
    if (this.directory() === node.path || this.directory().startsWith(node.path + '/'))
      this.directory.set(parentOf(node.path));
    await this.reloadOpenDirectories();
  }

  async upload(event: Event) {
    const project = this.workspace.project();
    const input = event.target as HTMLInputElement;
    if (!project || !input.files?.length) return;
    const picked = Array.from(input.files);
    input.value = ''; // lets the same file be re-picked later
    const oversized = picked.filter((file) => file.size > MAX_UPLOAD_BYTES);
    const files = picked.filter((file) => file.size <= MAX_UPLOAD_BYTES);
    if (oversized.length > 0)
      this.message.error(
        `${oversized.map((file) => file.name).join(', ')} — over the 50 MB upload limit, skipped.`,
      );
    if (files.length === 0) return;
    const result = await this.files.port.importFiles(project.id, this.directory(), files);
    if (!result.ok) {
      this.message.error('Could not import — check the file names and try again.');
      return;
    }
    this.message.success(`Imported ${result.value.length} ${result.value.length === 1 ? 'file' : 'files'}`);
    await this.reloadOpenDirectories();
  }
}
