import { describe, expect, it } from 'vitest';
import { contrastRatio, themeIssues } from '@core/services/theme';
import { BUILT_IN_THEMES, DEFAULT_THEME_ID } from './themes';

/**
 * The presets are held to the same bar the customizer holds a user's theme to.
 * A shipped palette that would raise a contrast warning if you built it by hand
 * is a palette we should not be shipping.
 */
describe('built-in themes', () => {
  it.each(BUILT_IN_THEMES.map((entry) => [entry.name, entry] as const))(
    '%s passes validation with no warnings',
    (_name, definition) => {
      expect(themeIssues(definition)).toEqual([]);
    },
  );

  it('has unique ids and a default that exists', () => {
    const ids = BUILT_IN_THEMES.map((entry) => entry.id);

    expect(new Set(ids).size).toBe(ids.length);
    expect(ids).toContain(DEFAULT_THEME_ID);
  });

  it('offers both a dark and a light ground', () => {
    const modes = new Set(BUILT_IN_THEMES.map((entry) => entry.mode));

    expect(modes).toEqual(new Set(['dark', 'light']));
  });

  it('keeps every verdict colour distinguishable from the surface', () => {
    for (const definition of BUILT_IN_THEMES) {
      for (const key of ['success', 'warning', 'error', 'info'] as const) {
        const ratio = contrastRatio(definition.palette[key], definition.palette.surface);
        expect(ratio, `${definition.name} ${key} = ${ratio.toFixed(2)}:1`).toBeGreaterThanOrEqual(3);
      }
    }
  });
});
