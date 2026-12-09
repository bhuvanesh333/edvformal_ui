import { isTextEntryTarget } from '@shared/utils/keyboardShortcuts';
import { fileIconFor, folderIconFor } from '../file-icons/file-icons.component';
import { ChangeDetectionStrategy, Component, computed, inject, input, output, signal } from '@angular/core';
import { NzAlertModule } from 'ng-zorro-antd/alert';
import { NzBadgeModule } from 'ng-zorro-antd/badge';
import { NzButtonModule } from 'ng-zorro-antd/button';
import { NzDropDownModule, NzContextMenuService, NzDropdownMenuComponent } from 'ng-zorro-antd/dropdown';
import { NzEmptyModule } from 'ng-zorro-antd/empty';
import { NzIconModule } from 'ng-zorro-antd/icon';
import { NzMenuModule } from 'ng-zorro-antd/menu';
import { NzTooltipModule } from 'ng-zorro-antd/tooltip';
import type { WorkspaceFileNode } from '@core/domain/models';
import { WorkspaceStateService } from '@features/workspace/workspace-state.service';
import { ProjectFilesStateService } from '@features/project-files/project-files-state.service';
import { ExplorerPreferencesService } from '@features/settings/explorer-preferences.service';
export type TreeAction =
  | 'new-file'
  | 'new-folder'
  | 'import'
  | 'rename'
  | 'cut'
  | 'copy'
  | 'paste'
  | 'delete'
  | 'refresh';

/**
 * `run/run.tcl` (the TCL run flow always looks for it at exactly that path)
 * and `run` itself. The server refuses these regardless; this just keeps the
 * operator from hitting that as an error after confirming a delete.
 */
export const isProtectedPath = (path: string): boolean => path === 'run/run.tcl' || path === 'run';

const parentOf = (path: string): string => (path.includes('/') ? path.slice(0, path.lastIndexOf('/')) : '');

@Component({
  selector: 'app-workspace-file-tree',
  standalone: true,
  imports: [
    NzAlertModule,
    NzBadgeModule,
    NzButtonModule,
    NzDropDownModule,
    NzEmptyModule,
    NzIconModule,
    NzMenuModule,
    NzTooltipModule,
  ],
  templateUrl: './workspace-file-tree.component.html',
  styleUrl: './workspace-file-tree.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class WorkspaceFileTreeComponent {
  readonly preferences = inject(ExplorerPreferencesService);
  readonly state = inject(ProjectFilesStateService);
  readonly workspace = inject(WorkspaceStateService);
  readonly selectedPath = input<string | null>(null);
  /** Whether something is cut or copied, waiting for a "Paste". */
  readonly canPaste = input(false);
  readonly isProtected = isProtectedPath;
  readonly internalFoldersLabel = computed(() =>
    this.preferences.showGenerated() ? 'Hide internal/generated folders' : 'Show internal/generated folders',
  );
  /** React `WatchIndicator`: live socket, server-side polling, or no events. */
  readonly watchStatus = computed(() => {
    const event = this.state.watch();
    const live = event !== null && event.type !== 'error' && event.type !== 'closed';
    if (live && event.type === 'ready' && event.degraded)
      return {
        badge: 'warning' as const,
        label: 'Polling',
        tip: 'The server is polling the filesystem; updates may lag',
      };
    if (live)
      return { badge: 'processing' as const, label: 'Live', tip: 'Changes on disk appear automatically' };
    return { badge: 'default' as const, label: 'Offline', tip: 'Not receiving change events; use refresh' };
  });
  readonly action = output<{ action: TreeAction; node: WorkspaceFileNode | null }>();
  private readonly contextMenu = inject(NzContextMenuService);
  readonly menuNode = signal<WorkspaceFileNode | null>(null);
  indent(level: number): number[] {
    return Array.from({ length: level }, (_, i) => i);
  }
  iconFor(node: WorkspaceFileNode): { type: string; color: string } {
    return node.isDirectory ? folderIconFor(this.expanded().has(node.path)) : fileIconFor(node.name);
  }

  openMenu(event: MouseEvent, node: WorkspaceFileNode, menu: NzDropdownMenuComponent): void {
    event.preventDefault();
    this.menuNode.set(node);
    this.nodeSelected.emit(node);
    this.contextMenu.create(event, menu);
  }
  emit(action: TreeAction): void {
    this.contextMenu.close();
    this.action.emit({ action, node: this.menuNode() });
  }
  onKeydown(event: KeyboardEvent): void {
    if (
      event.defaultPrevented ||
      !(event.ctrlKey || event.metaKey) ||
      event.altKey ||
      event.shiftKey ||
      isTextEntryTarget(event.target)
    )
      return;
    const key = event.key.toLowerCase();
    const action = key === 'c' ? 'copy' : key === 'x' ? 'cut' : key === 'v' ? 'paste' : null;
    if (!action) return;
    // Resolve the focused row directly: key events can arrive before selectedPath's next render.
    const row = event.target instanceof Element ? event.target.closest('[data-tree-path]') : null;
    const path = row?.getAttribute('data-tree-path') ?? this.selectedPath();
    const node = this.rows().find((entry) => entry.node.path === path)?.node ?? null;
    if (action !== 'paste' && !node) return;
    event.preventDefault();
    event.stopPropagation();
    if (node) this.nodeSelected.emit(node);
    this.action.emit({ action, node });
  }
  /** Drag-to-move: the node being dragged and the row currently hovered as a drop target. */
  readonly dragged = signal<WorkspaceFileNode | null>(null);
  readonly dropTarget = signal<string | null>(null);
  /** A drop resolved to a destination folder (a folder row itself, or a file row's parent). */
  readonly moved = output<{ node: WorkspaceFileNode; destDir: string }>();
  dragOver(event: DragEvent, target: WorkspaceFileNode): void {
    if (!this.dragged()) return;
    event.preventDefault();
    this.dropTarget.set(target.isDirectory ? target.path : null);
  }
  drop(event: DragEvent, target: WorkspaceFileNode): void {
    event.preventDefault();
    const node = this.dragged();
    this.dragged.set(null);
    this.dropTarget.set(null);
    if (!node || node.path === target.path) return;
    // On a folder files into it; on a file lands beside it, in its parent.
    this.moved.emit({ node, destDir: target.isDirectory ? target.path : parentOf(target.path) });
  }
  readonly nodeSelected = output<WorkspaceFileNode>();
  readonly fileSelected = output<WorkspaceFileNode>();
  readonly directorySelected = output<string>();
  readonly expanded = signal<ReadonlySet<string>>(new Set(['']));
  readonly rows = computed(() => {
    const result: { node: WorkspaceFileNode; level: number }[] = [];
    const directories = this.state.directories();
    const expanded = this.expanded();
    const visit = (path: string, level: number) => {
      for (const node of directories.get(path)?.entries ?? []) {
        if (!this.preferences.visible(node.path)) continue;
        result.push({ node, level });
        if (node.isDirectory && expanded.has(node.path)) visit(node.path, level + 1);
      }
    };
    visit('', 0);
    return result;
  });
  toggle(node: WorkspaceFileNode) {
    this.nodeSelected.emit(node);
    if (!node.isDirectory) {
      this.fileSelected.emit(node);
      return;
    }
    this.directorySelected.emit(node.path);
    this.expanded.update((items) => {
      const next = new Set(items);
      if (next.has(node.path)) next.delete(node.path);
      else next.add(node.path);
      return next;
    });
    if (this.expanded().has(node.path)) void this.state.loadDirectory(node.path);
  }
}
