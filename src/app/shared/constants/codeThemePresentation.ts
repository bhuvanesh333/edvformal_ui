/**
 * The editor's syntax colour theme — a `monaco.editor.IStandaloneThemeData`
 * name, either one monaco ships (`vs-dark`, `vs`, `hc-black`) or one this app
 * registers itself (`monokai-alt`, see `monokaiAltTheme.ts`).
 */
export type CodeThemeId = 'vs-dark' | 'vs' | 'hc-black' | 'monokai-alt';

export interface CodeThemePresentation {
  readonly label: string;
  readonly description: string;
}

export const CODE_THEME_PRESENTATION: Readonly<Record<CodeThemeId, CodeThemePresentation>> = {
  'vs-dark': {
    label: 'Dark (default)',
    description: "Monaco's own dark theme — the app's default since day one.",
  },
  vs: {
    label: 'Light',
    description: "Monaco's light theme, for a bright room.",
  },
  'hc-black': {
    label: 'High Contrast',
    description: 'Maximum separation between tokens, for low-vision accessibility.',
  },
  'monokai-alt': {
    label: 'Monokai Alt',
    description: 'Pink control flow, green definitions, yellow strings, purple numbers.',
  },
};

export const CODE_THEME_OPTIONS: readonly CodeThemeId[] = ['vs-dark', 'vs', 'hc-black', 'monokai-alt'];

const isCodeThemeId = (value: unknown): value is CodeThemeId =>
  typeof value === 'string' && value in CODE_THEME_PRESENTATION;

/** Reads a stored preference, falling back to the app's long-standing default. */
export const toCodeThemeId = (value: unknown): CodeThemeId => (isCodeThemeId(value) ? value : 'vs-dark');
