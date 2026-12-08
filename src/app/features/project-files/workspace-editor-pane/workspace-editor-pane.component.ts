import { NgTemplateOutlet } from '@angular/common';
import { NzAlertModule } from 'ng-zorro-antd/alert';
import { NzButtonModule } from 'ng-zorro-antd/button';
import { NzEmptyModule } from 'ng-zorro-antd/empty';
import { NzIconModule } from 'ng-zorro-antd/icon';
import { NzTabsModule } from 'ng-zorro-antd/tabs';
import { NzTooltipModule } from 'ng-zorro-antd/tooltip';
import { languageForPath } from '@features/editor/monaco/languageForPath';
import { ChangeDetectionStrategy, Component, computed, effect, inject, signal } from '@angular/core';
import { PreferencesStateService } from '@features/settings/preferences-state.service';
import { CodeEditorComponent } from '@features/editor/code-editor/code-editor.component';
import type { EditorDocument } from '@features/editor/editor-state.service';
import { EditorStateService } from '@features/editor/editor-state.service';
import { WorkspaceStateService } from '@features/workspace/workspace-state.service';
@Component({
  selector: 'app-workspace-editor-pane',
  standalone: true,
  imports: [
    CodeEditorComponent,
    NgTemplateOutlet,
    NzAlertModule,
    NzButtonModule,
    NzEmptyModule,
    NzIconModule,
    NzTabsModule,
    NzTooltipModule,
  ],
  templateUrl: './workspace-editor-pane.component.html',
  styleUrl: './workspace-editor-pane.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class WorkspaceEditorPaneComponent {
  readonly editor = inject(EditorStateService);
  readonly preferences = inject(PreferencesStateService);
  /** Caret position reported by the editor; resets when another tab opens. */
  readonly cursor = signal({ line: 1, column: 1 });
  constructor() {
    // A different file starts at its own caret, not the previous file's.
    effect(() => {
      this.active()?.path;
      this.cursor.set({ line: 1, column: 1 });
    });
  }
  readonly workspace = inject(WorkspaceStateService);
  readonly documents = computed(() =>
    this.editor.documents().filter((d) => d.projectId === this.workspace.project()?.id),
  );
  readonly active = computed(() =>
    this.editor.active()?.projectId === this.workspace.project()?.id ? this.editor.active() : null,
  );
  readonly activeIndex = computed(() =>
    Math.max(
      0,
      this.documents().findIndex((d) => d.path === this.active()?.path),
    ),
  );
  readonly isDirty = computed(() => {
    const doc = this.active();
    return !!doc && doc.content !== doc.savedContent;
  });
  name(path: string): string {
    return path.split('/').pop() ?? path;
  }
  lineCount(doc: EditorDocument): number {
    return doc.content.split('\n').length;
  }
  language(path: string): string {
    return languageForPath(path);
  }
  select(index: number): void {
    const doc = this.documents()[index];
    if (doc && doc.path !== this.active()?.path) void this.editor.open(doc.projectId, doc.path);
  }
  saveActive(): void {
    const doc = this.active();
    if (doc) void this.editor.save(doc.projectId, doc.path);
  }
  close(document: EditorDocument) {
    const result = this.editor.close(document.projectId, document.path);
    if (!result.ok && window.confirm('Discard unsaved changes to ' + document.path + '?'))
      this.editor.close(document.projectId, document.path, true);
  }
  change(document: EditorDocument, content: string) {
    this.editor.updateContent(document.projectId, document.path, content);
  }
}
