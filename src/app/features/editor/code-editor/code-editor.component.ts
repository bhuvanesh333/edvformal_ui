import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  effect,
  ElementRef,
  inject,
  input,
  output,
  signal,
  viewChild,
} from '@angular/core';
import { NzDropDownModule, NzContextMenuService, type NzDropdownMenuComponent } from 'ng-zorro-antd/dropdown';
import { NzMenuModule } from 'ng-zorro-antd/menu';
import { runEditorCommand, type EditorCommandId } from '../editorCommands';
import { PreferencesStateService } from '@features/settings/preferences-state.service';
import { toCodeThemeId } from '@shared/constants/codeThemePresentation';
import type { EditorDocument } from '@features/editor/editor-state.service';
import { WorkspaceStateService } from '@features/workspace/workspace-state.service';
import type * as Monaco from 'monaco-editor/editor/editor.api';
import { EditorStateService } from '../editor-state.service';
import { LanguageServerService } from '../language-server.service';
import { languageForPath } from '../monaco/languageForPath';
import { registerActiveEditor } from '../activeEditorRegistry';
/** Same items and keys as the React editor's right-click menu. */
export const CONTEXT_MENU_ITEMS: readonly (
  | { readonly type: 'divider' }
  | { readonly key: EditorCommandId; readonly label: string; readonly writes: boolean }
)[] = [
  { key: 'undo', label: 'Undo', writes: true },
  { key: 'redo', label: 'Redo', writes: true },
  { type: 'divider' },
  { key: 'cut', label: 'Cut', writes: true },
  { key: 'copy', label: 'Copy', writes: false },
  { key: 'paste', label: 'Paste', writes: true },
  { type: 'divider' },
  { key: 'goToLine', label: 'Go to Line/Column...', writes: false },
  { key: 'find', label: 'Find', writes: false },
  { key: 'replace', label: 'Replace', writes: true },
  { type: 'divider' },
  { key: 'toggleLineComment', label: 'Toggle Line Comment', writes: true },
  { key: 'toggleBlockComment', label: 'Toggle Block Comment', writes: true },
  { type: 'divider' },
  { key: 'resetZoom', label: 'Reset Zoom', writes: false },
];

@Component({
  selector: 'app-code-editor',
  standalone: true,
  imports: [NzDropDownModule, NzMenuModule],
  templateUrl: './code-editor.component.html',
  styleUrl: './code-editor.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class CodeEditorComponent {
  private readonly preferences = inject(PreferencesStateService);
  private readonly language = inject(LanguageServerService);
  private readonly workspace = inject(WorkspaceStateService);
  private readonly state = inject(EditorStateService);
  private readonly contextMenus = inject(NzContextMenuService);
  readonly contextMenuItems = CONTEXT_MENU_ITEMS;
  readonly menu = viewChild<NzDropdownMenuComponent>('menu');
  readonly document = input.required<EditorDocument>();
  readonly readOnly = input(false);
  readonly ignoreSourceLock = input(false);
  readonly contentChanged = output<string>();
  readonly saveRequested = output<void>();
  /** Show the context menu's "Go to RTL" item (React `onGoToRtl` being supplied). */
  readonly goToRtlEnabled = input(false);
  /** The identifier under the caret and its 1-based line, from the "Go to RTL" item. */
  readonly goToRtl = output<{ word: string; line: number }>();
  /**
   * Force the minimap on or off, ignoring the editor setting — the Explorer's
   * IDE-style preview always shows it (React `CodeEditor.minimap`).
   */
  readonly minimap = input<boolean | undefined>(undefined);
  /** Caret position (1-based), for a host's own status read-out. */
  readonly cursorChanged = output<{ line: number; column: number }>();
  readonly host = viewChild.required<ElementRef<HTMLDivElement>>('host');
  readonly ready = signal(false);
  readonly error = signal('');
  private editor: Monaco.editor.IStandaloneCodeEditor | null = null;
  private monaco: typeof Monaco | null = null;
  private readonly models = new Map<string, Monaco.editor.ITextModel>();
  private destroyed = false;
  private unregisterActive: (() => void) | null = null;
  private updating = false;
  isReadOnly(): boolean {
    return this.readOnly() || (!!this.preferences.values()['sourceLock'] && !this.ignoreSourceLock());
  }
  openContextMenu(event: MouseEvent): void {
    event.preventDefault();
    const menu = this.menu();
    if (menu) this.contextMenus.create(event, menu);
  }
  runCommand(command: EditorCommandId): void {
    this.contextMenus.close();
    if (this.editor) runEditorCommand(this.editor, command);
  }
  requestGoToRtl(): void {
    this.contextMenus.close();
    // Monaco moves the caret to the right-clicked spot on mousedown even with
    // its own menu disabled, so the caret already reflects the click.
    const position = this.editor?.getPosition();
    const word = position ? this.editor?.getModel()?.getWordAtPosition(position)?.word : undefined;
    if (word && position) this.goToRtl.emit({ word, line: position.lineNumber });
  }
  constructor() {
    const destroy = inject(DestroyRef);
    let observer: ResizeObserver | null = null;
    afterNextRender(() => {
      void (async () => {
        try {
          const [monaco, setup] = await Promise.all([
            import('monaco-editor/editor/editor.api'),
            import('../monaco/setupMonaco'),
          ]);
          if (this.destroyed) return;
          setup.setupMonaco();
          this.monaco = monaco;
          this.editor = monaco.editor.create(this.host().nativeElement, {
            theme: 'vs-dark',
            editContext: false,
            automaticLayout: false,
            minimap: { enabled: false },
            fontSize: 13,
            fontFamily: "'JetBrains Mono', 'SF Mono', Menlo, Consolas, monospace",
            scrollBeyondLastLine: false,
            contextmenu: false,
            mouseWheelZoom: true,
          });
          if (!this.readOnly()) this.unregisterActive = registerActiveEditor(this.editor);
          this.editor.onDidChangeCursorPosition((event) =>
            this.cursorChanged.emit({ line: event.position.lineNumber, column: event.position.column }),
          );
          this.editor.onDidChangeModelContent(() => {
            if (!this.updating && this.editor) this.contentChanged.emit(this.editor.getValue());
          });
          this.editor.addCommand(monaco.KeyMod.CtrlCmd | monaco.KeyCode.KeyS, () =>
            this.saveRequested.emit(),
          );
          observer = new ResizeObserver(() => this.editor?.layout());
          observer.observe(this.host().nativeElement);
          this.ready.set(true);
        } catch (error) {
          this.error.set(error instanceof Error ? error.message : 'Editor could not load.');
        }
      })();
    });
    effect(() => {
      const values = this.preferences.values();
      const readOnly = this.readOnly() || (!!values['sourceLock'] && !this.ignoreSourceLock());
      if (!this.ready() || !this.editor || !this.monaco) return;
      this.editor.updateOptions({
        readOnly,
        fontSize: Number(values['fontSize']),
        tabSize: Number(values['tabSize']),
        wordWrap: values['wordWrap'] ? 'on' : 'off',
        minimap: { enabled: this.minimap() ?? Boolean(values['minimap']) },
      });
      for (const model of this.models.values()) model.updateOptions({ tabSize: Number(values['tabSize']) });
      this.monaco.editor.setTheme(toCodeThemeId(values['codeTheme']));
    });
    effect(() => {
      const doc = this.document();
      const project = this.workspace.project();
      const reveal = this.state.reveal();
      if (!this.ready() || !this.editor || !this.monaco) return;
      const key = JSON.stringify([doc.projectId, doc.path]);
      let model = this.models.get(key);
      if (!model) {
        model = this.monaco.editor.createModel(
          doc.content,
          languageForPath(doc.path),
          this.monaco.Uri.from({
            scheme: 'inmemory',
            authority: doc.projectId,
            path: '/' + doc.path,
          }),
        );
        model.updateOptions({ tabSize: Number(this.preferences.values()['tabSize']) });
        this.models.set(key, model);
      }
      if (!this.readOnly()) this.language.connect(this.monaco, project);
      this.updating = true;
      try {
        if (model.getValue() !== doc.content) model.setValue(doc.content);
        if (this.editor.getModel() !== model) this.editor.setModel(model);
        if (reveal && reveal.projectId === doc.projectId && reveal.path === doc.path) {
          this.editor.revealLineInCenter(reveal.line);
          this.editor.setPosition({
            lineNumber: reveal.line,
            column: reveal.column,
          });
        }
      } finally {
        this.updating = false;
      }
    });
    destroy.onDestroy(() => {
      this.destroyed = true;
      observer?.disconnect();
      this.unregisterActive?.();
      this.editor?.dispose();
      for (const model of this.models.values()) model.dispose();
    });
  }
}
