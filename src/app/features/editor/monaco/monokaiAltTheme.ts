import type { editor } from 'monaco-editor';

/** Registered name — pass to `<Editor theme="monokai-alt">` and `monaco.editor.setTheme`. */
export const MONOKAI_ALT_THEME_ID = 'monokai-alt';

/**
 * Monokai Alt: the warm classic Monokai's higher-contrast successor (the
 * palette most editors ship today as "Monokai Pro") — cooler charcoal ground,
 * pink control flow, green definitions, yellow strings, purple numbers, cyan
 * predefined/system calls. Token names below match this app's own Monarch
 * tokenizers (`systemVerilogLanguage`, `sbyLanguage`, `tclLanguage`), not just
 * monaco's generic defaults, so `.sv`/`.sby`/`.tcl` files are fully covered —
 * `inherit: true` falls back to `vs-dark` for anything still unstyled.
 */
export const monokaiAltTheme: editor.IStandaloneThemeData = {
  base: 'vs-dark',
  inherit: true,
  rules: [
    { token: 'comment', foreground: '727072', fontStyle: 'italic' },

    { token: 'keyword', foreground: 'ff6188' },
    // Real Monokai does not split control flow from other keywords the way
    // VS Code's Dark+ does — both stay the same pink here, unlike `type`.
    { token: 'keyword.flow', foreground: 'ff6188' },
    { token: 'keyword.control', foreground: 'ff6188' },
    { token: 'keyword.directive', foreground: 'ff6188', fontStyle: 'italic' },

    { token: 'string', foreground: 'ffd866' },
    { token: 'string.escape', foreground: 'fc9867' },

    { token: 'number', foreground: 'ab9df2' },

    { token: 'identifier', foreground: 'fcfcfa' },
    { token: 'identifier.task', foreground: 'a9dc76' },
    { token: 'predefined', foreground: '78dce8' },
    { token: 'type', foreground: '78dce8' },

    { token: 'annotation', foreground: 'fc9867' },
    { token: 'attribute.name', foreground: 'fc9867' },
    { token: 'attribute.value', foreground: 'ffd866' },

    { token: 'operator', foreground: 'ff6188' },
    { token: 'delimiter', foreground: '939293' },
    { token: 'invalid', foreground: '2d2a2e', background: 'ff6188' },
  ],
  colors: {
    'editor.background': '#2d2a2e',
    'editor.foreground': '#fcfcfa',
    // Not '#fcfcfa': that is exactly this theme's text colour, which makes
    // the caret vanish into the characters beside it. Its own palette cyan
    // instead — 8.9:1 against the background, and a hue no body text uses.
    'editorCursor.foreground': '#78dce8',
    'editor.lineHighlightBackground': '#363337',
    'editor.selectionBackground': '#5b595c',
    'editorLineNumber.foreground': '#727072',
    'editorLineNumber.activeForeground': '#fcfcfa',
    'editorIndentGuide.background1': '#444148',
    'editorIndentGuide.activeBackground1': '#727072',
    'editorWhitespace.foreground': '#444148',
    'editorGutter.background': '#2d2a2e',
  },
};
