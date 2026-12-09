import { NgTemplateOutlet } from '@angular/common';
import { NzAlertModule } from 'ng-zorro-antd/alert';
import { NzContextMenuService, NzDropDownModule, type NzDropdownMenuComponent } from 'ng-zorro-antd/dropdown';
import { NzMenuModule } from 'ng-zorro-antd/menu';
import { NzModalModule, NzModalService } from 'ng-zorro-antd/modal';
import { NzButtonModule } from 'ng-zorro-antd/button';
import { NzEmptyModule } from 'ng-zorro-antd/empty';
import { NzIconModule } from 'ng-zorro-antd/icon';
import { NzTabsModule } from 'ng-zorro-antd/tabs';
import { NzTooltipModule } from 'ng-zorro-antd/tooltip';
import { languageForPath } from '@features/editor/monaco/languageForPath';
import { ChangeDetectionStrategy, Component, computed, effect, inject, signal, input } from '@angular/core';
import { ShellStateService } from '@features/shell/shell-state.service';
import { PreferencesStateService } from '@features/settings/preferences-state.service';
import { CodeEditorComponent } from '@features/editor/code-editor/code-editor.component';
import type { EditorDocument } from '@features/editor/editor-state.service';
import { EditorStateService } from '@features/editor/editor-state.service';
import { NzMessageService } from 'ng-zorro-antd/message';
import { injectService, TOKENS } from '@core/di/providers';
import { RtlOccurrencesModalComponent } from '@features/waveform/components/rtl-occurrences-modal/rtl-occurrences-modal.component';
import type { RtlOccurrencesState } from '@features/waveform/rtl-navigation.service';
import {
  findModuleInstance,
  findRtlOccurrences,
  moduleNameAtLine,
  type RtlOccurrence,
} from '@features/waveform/rtlSourceResolution';
import { WorkspaceStateService } from '@features/workspace/workspace-state.service';
@Component({
  selector: 'app-workspace-editor-pane',
  standalone: true,
  imports: [
    CodeEditorComponent,
    RtlOccurrencesModalComponent,
    NgTemplateOutlet,
    NzAlertModule,
    NzButtonModule,
    NzEmptyModule,
    NzDropDownModule,
    NzMenuModule,
    NzModalModule,
    NzIconModule,
    NzTabsModule,
    NzTooltipModule,
  ],
  templateUrl: './workspace-editor-pane.component.html',
  styleUrl: './workspace-editor-pane.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class WorkspaceEditorPaneComponent {
  readonly sourceEditor = input(false);
  readonly shell = inject(ShellStateService);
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
    this.editor.documents().filter((d) => d.projectId === (this.workspace.project()?.id ?? 'legacy')),
  );
  readonly active = computed(() =>
    this.editor.active()?.projectId === (this.workspace.project()?.id ?? 'legacy')
      ? this.editor.active()
      : null,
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
  private readonly message = inject(NzMessageService);
  private readonly rtlSchematic = injectService(TOKENS.RtlSchematic);
  /** Tab being dragged for reordering. */
  readonly draggedPath = signal<string | null>(null);
  readonly rtlOccurrences = signal<RtlOccurrencesState | null>(null);

  /** Tabs swap position on drop rather than the dragged one being inserted (React `swapTabs`). */
  dropOn(event: DragEvent, target: EditorDocument): void {
    event.preventDefault();
    const dragged = this.draggedPath();
    if (dragged) this.editor.swapDocuments(target.projectId, dragged, target.path);
    this.draggedPath.set(null);
  }
  /** The label a save notice uses: the legacy flow names the full path, a project file its bare name. */
  private label(doc: EditorDocument): string {
    return doc.projectId === 'legacy' ? doc.path : `'${this.name(doc.path)}'`;
  }
  saveActive(): void {
    const doc = this.active();
    if (doc) void this.save(doc);
  }
  async save(doc: EditorDocument): Promise<void> {
    if (doc.content === doc.savedContent) {
      this.message.info(
        `${doc.projectId === 'legacy' ? doc.path : this.name(doc.path)} has no unsaved changes`,
      );
      return;
    }
    const result = await this.editor.save(doc.projectId, doc.path);
    if (result.ok) this.message.success(`Saved ${this.label(doc)}`);
    else this.message.error(`Could not save ${this.label(doc)}`);
  }

  /** Editor right-click "Go to RTL": resolve the module the identifier sits in, then list its drivers/loads. */
  async goToRtl(doc: EditorDocument, word: string, line: number): Promise<void> {
    const moduleName = moduleNameAtLine(doc.content, line);
    if (!moduleName) {
      this.message.warning(`Couldn't tell which module "${word}" is declared in.`);
      return;
    }
    const topModule = this.workspace.project()?.topModule;
    if (!topModule) {
      this.message.warning('This project has no configured top module to elaborate against.');
      return;
    }
    const top = await this.rtlSchematic
      .logic({ projectId: doc.projectId, module: topModule })
      .catch(() => null);
    if (!top?.ok) {
      this.message.warning(`Couldn't elaborate the project's top module "${topModule}".`);
      return;
    }
    const resolution = await findModuleInstance(
      this.rtlSchematic,
      doc.projectId,
      topModule,
      top.value.cells,
      moduleName,
    ).catch(() => null);
    if (!resolution) {
      this.message.warning(`Couldn't find an instance of "${moduleName}" in ${topModule}'s RTL.`);
      return;
    }
    const { drivers, loads } = findRtlOccurrences(resolution.cells, word);
    if (drivers.length === 0 && loads.length === 0) {
      this.message.warning(`Couldn't find "${word}" in ${moduleName}'s RTL source.`);
      return;
    }
    this.rtlOccurrences.set({ signalName: word, drivers, loads });
  }
  async revealOccurrence(occurrence: RtlOccurrence): Promise<void> {
    const projectId = this.workspace.project()?.id;
    this.rtlOccurrences.set(null);
    if (!projectId) return;
    const { path, line, column } = occurrence.source;
    const result = await this.editor.open(projectId, path);
    if (result.ok) this.editor.reveal.set({ projectId, path, line, column: column ?? 1 });
  }
  private readonly modal = inject(NzModalService);
  private readonly contextMenu = inject(NzContextMenuService);
  /** The tab the right-click menu was opened on. */
  readonly menuDoc = signal<EditorDocument | null>(null);

  openTabMenu(event: MouseEvent, doc: EditorDocument, menu: NzDropdownMenuComponent): void {
    event.preventDefault();
    this.menuDoc.set(doc);
    this.contextMenu.create(event, menu);
  }
  close(document: EditorDocument) {
    const result = this.editor.close(document.projectId, document.path);
    if (result.ok) return;
    this.modal.confirm({
      nzTitle: 'Discard unsaved changes?',
      nzContent: `'${this.name(document.path)}' has changes that haven't been saved.`,
      nzOkText: 'Discard',
      nzOkDanger: true,
      nzOnOk: () => {
        this.editor.close(document.projectId, document.path, true);
      },
    });
  }
  /** Close Others / Close All: one confirm for the whole batch if any are dirty. */
  closeDocuments(documents: readonly EditorDocument[]): void {
    if (documents.length === 0) return;
    const dirty = documents.filter((d) => d.content !== d.savedContent);
    const run = () =>
      this.editor.closeMany(
        documents[0].projectId,
        documents.map((d) => d.path),
      );
    if (dirty.length === 0) {
      run();
      return;
    }
    this.modal.confirm({
      nzTitle: 'Discard unsaved changes?',
      nzContent:
        dirty.length === 1
          ? `'${this.name(dirty[0].path)}' has changes that haven't been saved.`
          : `${dirty.length} files have changes that haven't been saved.`,
      nzOkText: 'Discard',
      nzOkDanger: true,
      nzOnOk: run,
    });
  }
  closeOthers(keep: EditorDocument): void {
    this.closeDocuments(this.documents().filter((d) => d.path !== keep.path));
  }
  closeAll(): void {
    this.closeDocuments(this.documents());
  }
  change(document: EditorDocument, content: string) {
    this.editor.updateContent(document.projectId, document.path, content);
  }
}
