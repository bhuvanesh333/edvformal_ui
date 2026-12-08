import type { MonacoEditorInstance } from './activeEditorRegistry';

/** Editing commands shared by the editor and the shell's Edit menu. */
export type EditorCommandId =
  | 'undo'
  | 'redo'
  | 'cut'
  | 'copy'
  | 'copyAs'
  | 'paste'
  | 'goToLine'
  | 'find'
  | 'replace'
  | 'toggleLineComment'
  | 'toggleBlockComment'
  | 'resetZoom';

export function runEditorCommand(editor: MonacoEditorInstance, command: EditorCommandId): void {
  editor.focus();
  switch (command) {
    case 'undo':
    case 'redo':
      editor.trigger('edvformal', command, null);
      break;
    case 'cut':
      editor.trigger('edvformal', 'editor.action.clipboardCutAction', null);
      break;
    case 'copy':
    case 'copyAs':
      editor.trigger('edvformal', 'editor.action.clipboardCopyAction', null);
      break;
    case 'paste':
      editor.trigger('edvformal', 'editor.action.clipboardPasteAction', null);
      break;
    case 'goToLine':
      void editor.getAction('editor.action.gotoLine')?.run();
      break;
    case 'find':
      void editor.getAction('actions.find')?.run();
      break;
    case 'replace':
      void editor.getAction('editor.action.startFindReplaceAction')?.run();
      break;
    case 'toggleLineComment':
      void editor.getAction('editor.action.commentLine')?.run();
      break;
    case 'toggleBlockComment':
      void editor.getAction('editor.action.blockComment')?.run();
      break;
    case 'resetZoom':
      void editor.getAction('editor.action.fontZoomReset')?.run();
      break;
  }
}
