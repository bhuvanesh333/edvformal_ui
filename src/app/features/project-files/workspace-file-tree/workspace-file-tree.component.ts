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

const EXTENSION_ICONS: readonly (readonly [RegExp, string, string])[] = [
  [/\.(sv|svh|sva)$/i, 'thunderbolt', '#4fc1ff'],
  [/\.(v|vh)$/i, 'thunderbolt', '#8bc34a'],
  [/\.sby$/i, 'experiment', '#c586c0'],
  [/\.tcl$/i, 'setting', '#dcb67a'],
  [/\.ys$/i, 'apartment', '#e8a33d'],
  [/\.(vcd|yw|fst)$/i, 'fund-projection-screen', '#4ec9b0'],
  [/\.smt2$/i, 'fund-projection-screen', '#569cd6'],
  [/\.(md|markdown)$/i, 'file-markdown', '#519aba'],
  [/\.(json|toml|ya?ml|ini|cfg)$/i, 'setting', '#cbcb41'],
  [/\.(log|txt)$/i, 'file-text', '#a0a0a0'],
  [/\.(zip|gz|tar)$/i, 'file-zip', '#d4a72c'],
];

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
    if (node.isDirectory) {
      return { type: this.expanded().has(node.path) ? 'folder-open' : 'folder', color: '#dcb67a' };
    }
    const match = EXTENSION_ICONS.find(([pattern]) => pattern.test(node.name));
    return match ? { type: match[1], color: match[2] } : { type: 'file', color: '#a0a0a0' };
  }
  openMenu(event: MouseEvent, node: WorkspaceFileNode, menu: NzDropdownMenuComponent): void {
    event.preventDefault();
    this.menuNode.set(node);
    this.contextMenu.create(event, menu);
  }
  emit(action: TreeAction): void {
    this.contextMenu.close();
    this.action.emit({ action, node: this.menuNode() });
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
