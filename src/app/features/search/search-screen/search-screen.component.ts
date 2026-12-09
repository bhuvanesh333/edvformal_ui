import { NzAlertModule } from 'ng-zorro-antd/alert';
import { NzButtonModule } from 'ng-zorro-antd/button';
import { NzCheckboxModule } from 'ng-zorro-antd/checkbox';
import { NzEmptyModule } from 'ng-zorro-antd/empty';
import { NzIconModule } from 'ng-zorro-antd/icon';
import { NzInputModule } from 'ng-zorro-antd/input';
import { NzTagModule } from 'ng-zorro-antd/tag';
import { NzTooltipModule } from 'ng-zorro-antd/tooltip';
import { PanelComponent } from '@shared/components/panel/panel.component';
import { ScreenContainerComponent } from '@shared/components/screen-container/screen-container.component';
import { WorkspaceEditorPaneComponent } from '@features/project-files/workspace-editor-pane/workspace-editor-pane.component';
import { ChangeDetectionStrategy, Component, computed, inject, signal, output } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router } from '@angular/router';
import type { SearchMatch } from '@core/ports';
import { EditorStateService } from '@features/editor/editor-state.service';
import { WorkspaceStateService } from '@features/workspace/workspace-state.service';
import { SearchStateService } from '../search-state.service';
@Component({
  selector: 'app-search-screen',
  standalone: true,
  imports: [
    FormsModule,
    NzAlertModule,
    NzButtonModule,
    NzCheckboxModule,
    NzEmptyModule,
    NzIconModule,
    NzInputModule,
    NzTagModule,
    NzTooltipModule,
    PanelComponent,
    ScreenContainerComponent,
    WorkspaceEditorPaneComponent,
  ],
  templateUrl: './search-screen.component.html',
  styleUrl: './search-screen.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SearchScreenComponent {
  readonly resultOpened = output<void>();
  readonly workspace = inject(WorkspaceStateService);
  readonly editor = inject(EditorStateService);
  readonly search = inject(SearchStateService);
  private readonly router = inject(Router);
  query = '';
  include = '';
  caseSensitive = false;
  isRegex = false;
  includeGenerated = false;
  readonly submitted = signal<{ query: string; caseSensitive: boolean; isRegex: boolean } | null>(null);
  submit() {
    const project = this.workspace.project();
    if (!project) return;
    this.submitted.set({ query: this.query, caseSensitive: this.caseSensitive, isRegex: this.isRegex });
    void this.search.search(project.id, this.query, {
      include: this.include,
      caseSensitive: this.caseSensitive,
      isRegex: this.isRegex,
      includeGenerated: this.includeGenerated,
    });
  }
  readonly collapsed = signal<ReadonlySet<string>>(new Set());
  readonly preview = signal<{ path: string; line: number } | null>(null);
  readonly grouped = computed(() => {
    const byPath = new Map<string, SearchMatch[]>();
    for (const match of this.search.matches()) {
      const list = byPath.get(match.path);
      if (list) list.push(match);
      else byPath.set(match.path, [match]);
    }
    return [...byPath.entries()].map(([path, matches]) => ({ path, matches }));
  });
  readonly allCollapsed = computed(
    () => this.grouped().length > 0 && this.collapsed().size >= this.grouped().length,
  );
  nameOf(path: string): string {
    return path.slice(path.lastIndexOf('/') + 1);
  }
  folderOf(path: string): string {
    const cut = path.lastIndexOf('/');
    return cut === -1 ? '' : path.slice(0, cut);
  }
  /** The matching line windowed around the hit, or null when the hit has no length. */
  parts(match: SearchMatch) {
    const { text, matchStart, matchLength } = match;
    if (matchLength <= 0) return null;
    const windowStart = Math.max(0, matchStart - 40);
    return {
      windowStart,
      before: text.slice(windowStart, matchStart),
      hit: text.slice(matchStart, matchStart + matchLength),
      after: text.slice(matchStart + matchLength, matchStart + matchLength + 120),
    };
  }
  toggle(path: string): void {
    this.collapsed.update((set) => {
      const next = new Set(set);
      if (!next.delete(path)) next.add(path);
      return next;
    });
  }
  toggleAll(): void {
    this.collapsed.set(this.allCollapsed() ? new Set() : new Set(this.grouped().map((g) => g.path)));
  }
  async open(match: SearchMatch) {
    const project = this.workspace.project();
    if (!project) return;
    this.preview.set({ path: match.path, line: match.line });
    await this.editor.open(project.id, match.path);
    this.editor.reveal.set({
      projectId: project.id,
      path: match.path,
      line: match.line,
      column: match.column,
    });
  }
  async reveal(match: SearchMatch) {
    await this.open(match);
    await this.router.navigateByUrl('/files');
    this.resultOpened.emit();
  }
}
