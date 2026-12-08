import { describe, expect, it } from 'vitest';
import type { ThemeDefinition } from '../../domain/models/theme';
import { THEME_CONTRAST, PALETTE_KEYS } from '../../domain/models/theme';
import {
  contrastRatio,
  mixHex,
  normalizeHex,
  parseHex,
  readableOn,
  relativeLuminance,
  toHex,
  withAlpha,
} from './colorMath';
import {
  DEFAULT_SHAPE,
  DEFAULT_TYPOGRAPHY,
  applyThemePatch,
  duplicateTheme,
  normalizeThemeDefinition,
  parseThemeFile,
  serializeTheme,
  themeIssues,
  themeSurfaces,
} from './themeDefinition';

const theme = (overrides: Partial<ThemeDefinition> = {}): ThemeDefinition => ({
  id: 'test',
  name: 'Test',
  mode: 'dark',
  density: 'comfortable',
  typography: DEFAULT_TYPOGRAPHY,
  shape: DEFAULT_SHAPE,
  palette: {
    primary: '#f0b429',
    info: '#5b9dff',
    success: '#3ecf8e',
    warning: '#f0b429',
    error: '#ff6b6b',
    background: '#14161c',
    surface: '#1b1e26',
    elevated: '#21252f',
    border: '#333a45',
    text: '#e6e9ef',
    textSecondary: '#9aa3b2',
  },
  ...overrides,
});

describe('colour maths', () => {
  it('normalises the hex forms a person actually types', () => {
    expect(normalizeHex('#AABBCC')).toBe('#aabbcc');
    expect(normalizeHex('aabbcc')).toBe('#aabbcc');
    expect(normalizeHex('#abc')).toBe('#aabbcc');
    expect(normalizeHex(' #abc ')).toBe('#aabbcc');
    expect(normalizeHex('#abcd')).toBeNull();
    expect(normalizeHex('rebeccapurple')).toBeNull();
    expect(normalizeHex(42)).toBeNull();
  });

  it('round-trips through rgb', () => {
    expect(parseHex('#102030')).toEqual({ r: 16, g: 32, b: 48 });
    expect(toHex({ r: 16, g: 32, b: 48 })).toBe('#102030');
    expect(toHex({ r: -5, g: 300, b: 127.5 })).toBe('#00ff80');
  });

  it('mixes linearly and clamps the weight', () => {
    expect(mixHex('#000000', '#ffffff', 0)).toBe('#000000');
    expect(mixHex('#000000', '#ffffff', 1)).toBe('#ffffff');
    expect(mixHex('#000000', '#ffffff', 0.5)).toBe('#808080');
    expect(mixHex('#000000', '#ffffff', 5)).toBe('#ffffff');
    expect(mixHex('nonsense', '#ffffff', 0.5)).toBe('#000000');
  });

  it('computes WCAG luminance and contrast', () => {
    expect(relativeLuminance('#000000')).toBe(0);
    expect(relativeLuminance('#ffffff')).toBeCloseTo(1, 5);
    expect(contrastRatio('#000000', '#ffffff')).toBeCloseTo(21, 2);
    expect(contrastRatio('#ffffff', '#ffffff')).toBeCloseTo(1, 5);
    // Order must not matter.
    expect(contrastRatio('#1b1e26', '#e6e9ef')).toBeCloseTo(contrastRatio('#e6e9ef', '#1b1e26'), 6);
  });

  it('picks the readable foreground and formats alpha', () => {
    expect(readableOn('#000000', '#ffffff', '#000000')).toBe('#ffffff');
    expect(readableOn('#ffffff', '#ffffff', '#111111')).toBe('#111111');
    expect(withAlpha('#102030', 0.5)).toBe('rgb(16 32 48 / 0.5)');
    expect(withAlpha('#102030', 9)).toBe('rgb(16 32 48 / 1)');
  });
});

describe('themeSurfaces', () => {
  it('derives fills between the surface and the ink', () => {
    const surfaces = themeSurfaces(theme());

    expect(surfaces.surface).toBe('#1b1e26');
    expect(surfaces.lineSoft).not.toBe(surfaces.line);
    // Each fill step must sit strictly between the surface and the next one up.
    const luminance = [
      surfaces.surface,
      surfaces.fillSubtle,
      surfaces.fillSoft,
      surfaces.fill,
      surfaces.fillStrong,
    ].map(relativeLuminance);
    expect(luminance).toEqual([...luminance].sort((a, b) => a - b));
    expect(relativeLuminance(surfaces.inkFaint)).toBeLessThan(relativeLuminance(surfaces.inkDim));
  });

  it('derives lighter fills for a light theme without special-casing', () => {
    const light = theme({
      mode: 'light',
      palette: {
        ...theme().palette,
        surface: '#ffffff',
        text: '#1b1f27',
        background: '#eef0f4',
      },
    });
    const surfaces = themeSurfaces(light);

    expect(relativeLuminance(surfaces.fill)).toBeLessThan(relativeLuminance(surfaces.surface));
  });
});

describe('themeIssues', () => {
  it('accepts a sound palette', () => {
    expect(themeIssues(theme())).toEqual([]);
  });

  it('rejects a malformed colour before checking contrast', () => {
    const issues = themeIssues(theme({ palette: { ...theme().palette, primary: 'blue' } }));

    expect(issues).toHaveLength(1);
    expect(issues[0]).toMatchObject({
      severity: 'error',
      field: 'palette.primary',
    });
  });

  it('requires a name, a known mode and a known density', () => {
    expect(themeIssues(theme({ name: '  ' }))[0].field).toBe('name');
    expect(themeIssues(theme({ mode: 'sepia' as never })).some((issue) => issue.field === 'mode')).toBe(true);
    expect(themeIssues(theme({ density: 'roomy' as never })).some((issue) => issue.field === 'density')).toBe(
      true,
    );
  });

  it('bounds the type and shape scales', () => {
    expect(themeIssues(theme({ typography: { ...DEFAULT_TYPOGRAPHY, fontSize: 40 } }))[0].message).toContain(
      'Font size must be between',
    );
    expect(themeIssues(theme({ shape: { ...DEFAULT_SHAPE, radius: 99 } }))[0].message).toContain(
      'Corner radius',
    );
    expect(themeIssues(theme({ shape: { ...DEFAULT_SHAPE, lineWidth: 0 } }))[0].message).toContain(
      'Border width',
    );
  });

  it('warns when body text is unreadable on its own panel', () => {
    const issues = themeIssues(theme({ palette: { ...theme().palette, text: '#2a2f38' } }));
    const warning = issues.find((issue) => issue.field === 'palette.text');

    expect(warning?.severity).toBe('warning');
    expect(warning?.message).toContain(`WCAG AA wants ${THEME_CONTRAST.text}:1`);
  });

  it('warns about an invisible accent, flat panels and a mismatched mode', () => {
    const fields = (definition: ThemeDefinition) => themeIssues(definition).map((issue) => issue.field);

    expect(fields(theme({ palette: { ...theme().palette, primary: '#23262e' } }))).toContain(
      'palette.primary',
    );
    expect(fields(theme({ palette: { ...theme().palette, surface: '#14161c' } }))).toContain(
      'palette.surface',
    );
    expect(
      fields(
        theme({
          mode: 'dark',
          palette: {
            ...theme().palette,
            background: '#ffffff',
            surface: '#f4f4f4',
            text: '#111111',
          },
        }),
      ),
    ).toContain('mode');
    expect(fields(theme({ mode: 'light' }))).toContain('mode');
  });
});

describe('applyThemePatch and duplicateTheme', () => {
  it('merges one field at a time without dropping the rest of the palette', () => {
    const patched = applyThemePatch(theme(), {
      palette: { primary: '#ff0000' },
    });

    expect(patched.palette.primary).toBe('#ff0000');
    expect(patched.palette.text).toBe('#e6e9ef');
    for (const key of PALETTE_KEYS) expect(patched.palette[key]).toBeTruthy();
  });

  it('leaves untouched fields alone when the patch is empty', () => {
    expect(applyThemePatch(theme(), {})).toEqual(theme());
  });

  it('slugs the new name and remembers the base', () => {
    const copy = duplicateTheme(theme({ id: 'graphite' }), 'My Lab Theme');

    expect(copy.id).toBe('my-lab-theme');
    expect(copy.name).toBe('My Lab Theme');
    expect(copy.basedOn).toBe('graphite');
  });

  it('keeps the original base through a chain of copies', () => {
    const first = duplicateTheme(theme({ id: 'graphite' }), 'One');
    const second = duplicateTheme(first, 'Two');

    expect(second.basedOn).toBe('graphite');
  });

  it('avoids colliding with an existing id', () => {
    const copy = duplicateTheme(theme(), 'My Theme', ['my-theme', 'my-theme-2']);

    expect(copy.id).toBe('my-theme-3');
  });

  it('copies the nested objects rather than sharing them', () => {
    const original = theme();
    const copy = duplicateTheme(original, 'Copy');
    copy.palette.primary = '#000000';

    expect(original.palette.primary).toBe('#f0b429');
  });
});

describe('theme files', () => {
  it('round-trips an export', () => {
    const result = parseThemeFile(serializeTheme(theme({ description: 'Mine' })));

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.theme).toEqual(theme({ description: 'Mine' }));
  });

  it('accepts a bare definition as well as the wrapped export', () => {
    expect(parseThemeFile(JSON.stringify(theme())).ok).toBe(true);
  });

  it('reports unusable files instead of throwing', () => {
    expect(parseThemeFile('{oops')).toMatchObject({ ok: false });
    expect(parseThemeFile('{}')).toMatchObject({ ok: false });
    expect(parseThemeFile(JSON.stringify({ ...theme(), palette: {} }))).toMatchObject({ ok: false });
  });

  it('fills in the type and shape scales when a file omits them', () => {
    const bare = normalizeThemeDefinition({
      id: 'bare',
      name: 'Bare',
      mode: 'dark',
      density: 'compact',
      palette: theme().palette,
    });

    expect(bare?.typography).toEqual(DEFAULT_TYPOGRAPHY);
    expect(bare?.shape).toEqual(DEFAULT_SHAPE);
  });

  it('clamps out-of-range numbers rather than rejecting the file', () => {
    const clamped = normalizeThemeDefinition({
      ...theme(),
      typography: { ...DEFAULT_TYPOGRAPHY, fontSize: 900 },
      shape: { radius: -4, controlHeight: 1000, lineWidth: 7 },
    });

    expect(clamped?.typography.fontSize).toBe(20);
    expect(clamped?.shape).toEqual({
      radius: 0,
      controlHeight: 44,
      lineWidth: 3,
    });
  });

  it('rejects a theme whose palette would fail validation', () => {
    expect(
      normalizeThemeDefinition({
        ...theme(),
        palette: { ...theme().palette, text: 'x' },
      }),
    ).toBeNull();
    expect(normalizeThemeDefinition({ ...theme(), mode: 'sepia' })).toBeNull();
    expect(normalizeThemeDefinition({ ...theme(), name: '' })).toBeNull();
  });
});
