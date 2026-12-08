import * as monaco from 'monaco-editor/editor/editor.api';
import type { CodeThemeId } from '@shared/constants/codeThemePresentation';
import { MONOKAI_ALT_THEME_ID } from './monokaiAltTheme';

/**
 * The caret gets a colour of its own, distinct from the text around it.
 *
 * Two failure modes to avoid, and they pull in opposite directions. Monaco's
 * `vs-dark` ships a caret (`#AEAFAD`) dimmer than its own text (`#D4D4D4`),
 * so it is easy to lose in a dense file. But painting it *in* the text colour
 * is worse: a white caret sitting in white text is invisible precisely when
 * it matters, because the thing you are hunting for looks like the thing it
 * is standing next to.
 *
 * So each theme gets an accent caret instead — a different hue from body
 * text, at high contrast against the editor background. Luminance alone does
 * not separate it from text (a cyan caret and grey text sit at a similar
 * brightness); the hue does, and that is what the eye picks out when scanning
 * for where typing will land.
 */
interface CursorTheme {
  readonly base: monaco.editor.BuiltinTheme;
  /** Contrast against this theme's editor background, in a hue no body text uses. */
  readonly cursor: string;
}

const CURSOR_THEMES: Readonly<Record<string, CursorTheme>> = {
  // 7.3:1 against #1e1e1e. The app's own accent cyan, so the caret reads as
  // part of this product rather than as monaco's default grey.
  'vs-dark-cursor': { base: 'vs-dark', cursor: '#00bbdd' },
  // A light background needs the caret darkened, not brightened: the same
  // cyan on white is barely 2:1. This teal holds 5.4:1 against the page and
  // still separates from black text.
  'vs-cursor': { base: 'vs', cursor: '#0e7490' },
  // High contrast means exactly that — 13.7:1 against pure black.
  'hc-black-cursor': { base: 'hc-black', cursor: '#00e5ff' },
};

/** Built-in theme id → the registered variant carrying its caret colour. */
const VARIANT_OF: Readonly<Record<CodeThemeId, string>> = {
  'vs-dark': 'vs-dark-cursor',
  vs: 'vs-cursor',
  'hc-black': 'hc-black-cursor',
  // `monokai-alt` sets its own caret (see `monokaiAltTheme.ts`) in a colour
  // drawn from its palette, so it needs no variant.
  [MONOKAI_ALT_THEME_ID]: MONOKAI_ALT_THEME_ID,
};

/** Registers the caret variants. Called once from `setupMonaco`. */
export function defineCursorMatchedThemes(): void {
  for (const [id, { base, cursor }] of Object.entries(CURSOR_THEMES)) {
    monaco.editor.defineTheme(id, {
      base,
      // Everything else — every token rule and colour — comes from the base
      // theme, so these stay in step with whatever monaco ships.
      inherit: true,
      rules: [],
      colors: { 'editorCursor.foreground': cursor },
    });
  }
}

/** The monaco theme to actually apply for a stored `CodeThemeId`. */
export const monacoThemeFor = (theme: CodeThemeId): string => VARIANT_OF[theme] ?? theme;
