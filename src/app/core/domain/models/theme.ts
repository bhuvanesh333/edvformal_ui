/**
 * Theme model.
 *
 * A theme is **data**: a palette, a type scale and a shape scale. Built-in
 * presets and user-created themes are the same shape, so everything downstream
 * — the gallery, the customizer, export/import, the antd mapping — handles both
 * without branching on origin.
 *
 * Deliberately free of any antd type. `app/providers/theme.ts` maps a
 * definition onto antd's `ThemeConfig`; keeping the model independent means the
 * palette a user saved is not tied to one version of a component library's
 * token names.
 */

export type ThemeMode = 'dark' | 'light';
export type ThemeDensity = 'compact' | 'comfortable' | 'spacious';

/** The eleven colours a theme actually chooses. Everything else is derived. */
export interface ThemePalette {
  /** Accent: primary actions, active rail item, focus ring, cursor. */
  primary: string;
  info: string;
  success: string;
  warning: string;
  error: string;
  /** Page ground, behind every panel. */
  background: string;
  /** Panel and container surface. */
  surface: string;
  /** Raised surface: modals, dropdowns, popovers, tooltips. */
  elevated: string;
  /** Strong divider. Softer variants are derived from it. */
  border: string;
  /** Body text. */
  text: string;
  /** Labels, captions, units. */
  textSecondary: string;
}

export interface ThemeTypography {
  fontFamily: string;
  /** Tables, waveform values, code — anything that must align in columns. */
  monoFamily: string;
  /** Base UI size in px; antd derives the rest of the scale from it. */
  fontSize: number;
}

export interface ThemeShape {
  radius: number;
  /** Height of a default control; density scales the surrounding spacing. */
  controlHeight: number;
  /** Border width in px. High-contrast themes raise it. */
  lineWidth: number;
}

export interface ThemeDefinition {
  /** Stable slug; also the storage key for a custom theme. */
  id: string;
  name: string;
  description?: string;
  mode: ThemeMode;
  density: ThemeDensity;
  /** Id of the preset a custom theme was derived from, for "reset to base". */
  basedOn?: string;
  palette: ThemePalette;
  typography: ThemeTypography;
  shape: ThemeShape;
}

export type ThemeOrigin = 'preset' | 'custom';

/** A theme plus where it came from — what the gallery lists. */
export interface ThemeCatalogEntry {
  definition: ThemeDefinition;
  origin: ThemeOrigin;
}

export type ThemeIssueSeverity = 'error' | 'warning';

export interface ThemeIssue {
  severity: ThemeIssueSeverity;
  /** Dotted path of the offending field, e.g. `palette.primary`. */
  field: string;
  message: string;
}

/** The colours the app derives from a palette, for CSS and for canvas painters. */
export interface ThemeSurfaces {
  background: string;
  surface: string;
  elevated: string;
  /** Strong divider. */
  line: string;
  /** Divider inside a panel, one step softer. */
  lineSoft: string;
  /** Pressed control, active tab. */
  fillStrong: string;
  /** Selected row. */
  fill: string;
  /** Hover. */
  fillSoft: string;
  /** Zebra striping, ruler bands, inline code. */
  fillSubtle: string;
  ink: string;
  inkDim: string;
  inkFaint: string;
}

export const THEME_DENSITIES: readonly ThemeDensity[] = ['compact', 'comfortable', 'spacious'];
export const THEME_MODES: readonly ThemeMode[] = ['dark', 'light'];

/** Bounds the customizer enforces, so a saved theme is always usable. */
export const THEME_LIMITS = {
  fontSize: { min: 10, max: 20 },
  radius: { min: 0, max: 20 },
  controlHeight: { min: 22, max: 44 },
  lineWidth: { min: 1, max: 3 },
} as const;

/** WCAG AA thresholds the customizer checks a palette against. */
export const THEME_CONTRAST = {
  /** Body text on its surface. */
  text: 4.5,
  /** Secondary text and large/bold text. */
  secondary: 3,
  /** Non-text UI: borders, icons, accents. */
  ui: 3,
} as const;

export const PALETTE_KEYS: readonly (keyof ThemePalette)[] = [
  'primary',
  'info',
  'success',
  'warning',
  'error',
  'background',
  'surface',
  'elevated',
  'border',
  'text',
  'textSecondary',
];

export const themeSlug = (value: string): string =>
  value
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '') || 'theme';
