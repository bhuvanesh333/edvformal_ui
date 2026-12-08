import { describe, expect, it } from 'vitest';
import { CODE_THEME_OPTIONS, CODE_THEME_PRESENTATION, toCodeThemeId } from './codeThemePresentation';

describe('code theme presentation', () => {
  it('falls back to the long-standing default for anything unrecognised', () => {
    expect(toCodeThemeId('monokai-alt')).toBe('monokai-alt');
    expect(toCodeThemeId('nonexistent')).toBe('vs-dark');
    expect(toCodeThemeId(undefined)).toBe('vs-dark');
    expect(toCodeThemeId(3)).toBe('vs-dark');
  });

  it('every option has a label and description', () => {
    for (const id of CODE_THEME_OPTIONS) {
      expect(CODE_THEME_PRESENTATION[id].label.length).toBeGreaterThan(0);
      expect(CODE_THEME_PRESENTATION[id].description.length).toBeGreaterThan(0);
    }
  });

  it('includes monokai-alt', () => {
    expect(CODE_THEME_OPTIONS).toContain('monokai-alt');
  });
});
