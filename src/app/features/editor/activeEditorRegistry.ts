import type * as Monaco from 'monaco-editor';

export type MonacoEditorInstance = Monaco.editor.IStandaloneCodeEditor;

/**
 * The most recently mounted (or focused) code editor, app-wide. The Edit menu
 * lives in the persistent shell, outside any screen's editor, so it needs
 * "whichever editor the operator last looked at".
 */
let active: MonacoEditorInstance | null = null;

/** Registers an editor as active; returns the cleanup for teardown. */
export function registerActiveEditor(editor: MonacoEditorInstance): () => void {
  active = editor;
  const focusListener = editor.onDidFocusEditorWidget(() => {
    active = editor;
  });
  return () => {
    focusListener.dispose();
    if (active === editor) active = null;
  };
}

export function getActiveEditor(): MonacoEditorInstance | null {
  return active;
}
