import type { ThemeDefinition } from '@core/domain/models';
import { DEFAULT_SHAPE, DEFAULT_TYPOGRAPHY } from '@core/services/theme';

/**
 * Built-in themes.
 *
 * `Graphite` is the reference design's own palette — cyan accent on a cool
 * graphite ground, with the verdict colours (proven green, falsified red,
 * bounded blue, undetermined amber) the tool's status language is built on.
 * `EdvFormal` is the official brand kit as its own theme (cyan `#00bbdd`,
 * navy `#0e2a47`, slate `#64748b`, off-white `#f7fafc`) — see its own comment
 * below for how the four swatches map onto the palette. The rest are further
 * alternatives, not decoration: a light ground for a bright room, a blue-black
 * variant, and a high-contrast theme with thicker borders for accessibility.
 *
 * Every preset is checked against the same contrast rules the customizer
 * applies to a user's theme (`themes.test.ts`), so none of them ships a palette
 * the app would warn about if you built it by hand.
 */

const base = {
  density: 'comfortable',
  typography: DEFAULT_TYPOGRAPHY,
  shape: DEFAULT_SHAPE,
} as const;

export const GRAPHITE_THEME: ThemeDefinition = {
  ...base,
  id: 'graphite',
  name: 'edvFormal Graphite',
  description: 'Cyan on graphite — the reference palette, tuned for long sessions in a dim room.',
  mode: 'dark',
  palette: {
    primary: '#00bbdd',
    info: '#5b9dff',
    success: '#3ecf8e',
    // Kept amber: this is the "undetermined" verdict colour, not decoration —
    // recolouring it to match the new accent would blur that semantic meaning.
    warning: '#f0b429',
    error: '#ff6b6b',
    background: '#14161c',
    surface: '#1b1e26',
    elevated: '#21252f',
    border: '#333a45',
    text: '#e6e9ef',
    textSecondary: '#9aa3b2',
  },
};

/**
 * The official brand kit, as its own theme — four swatches, each used
 * directly rather than reinterpreted: `#00bbdd` accent, `#0e2a47` ground,
 * `#64748b` divider, `#f7fafc` text. `surface`/`elevated` are the ground
 * lifted 6%/12% toward the off-white — a step, not a new colour, so panels
 * and modals read as the same navy raised rather than a different material.
 * `border` is the slate swatch used at full strength, not diluted: it is the
 * one colour in the kit whose job is exactly "divider", so there is nothing
 * to derive. Verdict colours are shared with Graphite — brand colour and
 * status colour are different jobs, and the tool's proven/falsified/bounded/
 * undetermined language should read the same regardless of theme.
 */
export const EDVFORMAL_THEME: ThemeDefinition = {
  ...base,
  id: 'edvformal',
  name: 'edvFormal',
  description: 'The brand kit as a theme — cyan on navy, straight from the four official swatches.',
  mode: 'dark',
  palette: {
    primary: '#00bbdd',
    info: '#5b9dff',
    success: '#3ecf8e',
    warning: '#f0b429',
    error: '#ff6b6b',
    background: '#0e2a47',
    surface: '#1c3652',
    elevated: '#2a435d',
    border: '#64748b',
    text: '#f7fafc',
    textSecondary: '#97a3b3',
  },
};

export const DAYLIGHT_THEME: ThemeDefinition = {
  ...base,
  id: 'daylight',
  name: 'edvFormal Daylight',
  description: 'The same identity on a light ground, with the accent darkened to stay legible.',
  mode: 'light',
  palette: {
    primary: '#9a6700',
    info: '#1a5fd0',
    success: '#137a52',
    warning: '#8a5a00',
    error: '#c8272d',
    background: '#eef0f4',
    surface: '#ffffff',
    elevated: '#ffffff',
    border: '#c9cfd8',
    text: '#1b1f27',
    textSecondary: '#596273',
  },
};

export const MIDNIGHT_THEME: ThemeDefinition = {
  ...base,
  id: 'midnight',
  name: 'Midnight Cyan',
  description: 'Cyan accent on blue-black, leaving amber free to mean "undetermined".',
  mode: 'dark',
  palette: {
    primary: '#4cc9d6',
    info: '#5b9dff',
    success: '#3ecf8e',
    warning: '#f0b429',
    error: '#ff6b6b',
    background: '#0e1219',
    surface: '#151b24',
    elevated: '#1d2530',
    border: '#2c3846',
    text: '#e3e9f2',
    textSecondary: '#94a3b8',
  },
};

export const HIGH_CONTRAST_THEME: ThemeDefinition = {
  ...base,
  id: 'high-contrast',
  name: 'High Contrast',
  description: 'Maximum separation: black ground, white text, thicker borders, square corners.',
  mode: 'dark',
  density: 'spacious',
  shape: { radius: 2, controlHeight: 32, lineWidth: 2 },
  palette: {
    primary: '#ffc53d',
    info: '#69b1ff',
    success: '#5ddc9a',
    warning: '#ffd666',
    error: '#ff9c9c',
    background: '#000000',
    surface: '#0b0b0d',
    elevated: '#17181c',
    border: '#8c95a4',
    text: '#ffffff',
    textSecondary: '#d5dae2',
  },
};

export const BUILT_IN_THEMES: readonly ThemeDefinition[] = [
  GRAPHITE_THEME,
  EDVFORMAL_THEME,
  DAYLIGHT_THEME,
  MIDNIGHT_THEME,
  HIGH_CONTRAST_THEME,
];

export const DEFAULT_THEME_ID = GRAPHITE_THEME.id;
