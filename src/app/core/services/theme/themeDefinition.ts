import type {
  ThemeDefinition,
  ThemeDensity,
  ThemeIssue,
  ThemeMode,
  ThemePalette,
  ThemeShape,
  ThemeSurfaces,
  ThemeTypography,
} from '../../domain/models/theme';
import {
  PALETTE_KEYS,
  THEME_CONTRAST,
  THEME_DENSITIES,
  THEME_LIMITS,
  THEME_MODES,
  themeSlug,
} from '../../domain/models/theme';
import { contrastRatio, mixHex, normalizeHex, relativeLuminance } from './colorMath';

/**
 * Theme algebra: validation, derivation and the merge the customizer edits
 * through. All pure — the same functions back the unit tests, the live preview
 * and the import path.
 */

/** Deep-partial patch shape the customizer dispatches. */
export interface ThemePatch {
  name?: string;
  description?: string;
  mode?: ThemeMode;
  density?: ThemeDensity;
  palette?: Partial<ThemePalette>;
  typography?: Partial<ThemeTypography>;
  shape?: Partial<ThemeShape>;
}

export function applyThemePatch(base: ThemeDefinition, patch: ThemePatch): ThemeDefinition {
  return {
    ...base,
    ...(patch.name === undefined ? {} : { name: patch.name }),
    ...(patch.description === undefined ? {} : { description: patch.description }),
    ...(patch.mode === undefined ? {} : { mode: patch.mode }),
    ...(patch.density === undefined ? {} : { density: patch.density }),
    palette: { ...base.palette, ...patch.palette },
    typography: { ...base.typography, ...patch.typography },
    shape: { ...base.shape, ...patch.shape },
  };
}

/** A copy under a new identity, remembering what it came from. */
export function duplicateTheme(
  base: ThemeDefinition,
  name: string,
  existingIds: readonly string[] = [],
): ThemeDefinition {
  const slug = themeSlug(name);
  let id = slug;
  let suffix = 2;
  while (existingIds.includes(id)) id = `${slug}-${suffix++}`;
  return {
    ...base,
    id,
    name,
    basedOn: base.basedOn ?? base.id,
    palette: { ...base.palette },
    typography: { ...base.typography },
    shape: { ...base.shape },
  };
}

/**
 * The colours the app derives rather than asks for.
 *
 * Deriving fills and soft lines from the palette — instead of adding eleven
 * more colour pickers — is what keeps a user-made theme coherent: a hover fill
 * is always the surface nudged toward the ink, whatever the two colours are.
 */
export function themeSurfaces(definition: ThemeDefinition): ThemeSurfaces {
  const { background, surface, elevated, border, text, textSecondary } = definition.palette;
  return {
    background,
    surface,
    elevated,
    line: border,
    lineSoft: mixHex(border, surface, 0.45),
    // Four steps matching antd's own fill ladder, so a hand-written rule and
    // an antd component asked for "hover" land on the same colour.
    fillStrong: mixHex(surface, text, 0.16),
    fill: mixHex(surface, text, 0.11),
    fillSoft: mixHex(surface, text, 0.075),
    fillSubtle: mixHex(surface, text, 0.04),
    ink: text,
    inkDim: textSecondary,
    inkFaint: mixHex(textSecondary, background, 0.45),
  };
}

/**
 * Validation. Errors block saving; warnings do not.
 *
 * The contrast checks are the point of this function: the customizer lets a
 * user pick any colour, and a palette whose body text sits at 2:1 on its own
 * panel is unusable in a way that is easy to miss while picking it.
 */
export function themeIssues(definition: ThemeDefinition): ThemeIssue[] {
  const issues: ThemeIssue[] = [];

  if (!definition.name.trim()) {
    issues.push({
      severity: 'error',
      field: 'name',
      message: 'A theme needs a name.',
    });
  }
  if (!THEME_MODES.includes(definition.mode)) {
    issues.push({
      severity: 'error',
      field: 'mode',
      message: 'Mode must be dark or light.',
    });
  }
  if (!THEME_DENSITIES.includes(definition.density)) {
    issues.push({
      severity: 'error',
      field: 'density',
      message: 'Density must be compact, comfortable or spacious.',
    });
  }

  for (const key of PALETTE_KEYS) {
    if (!normalizeHex(definition.palette[key])) {
      issues.push({
        severity: 'error',
        field: `palette.${key}`,
        message: `${key} must be a hex colour such as #1b1e26.`,
      });
    }
  }
  if (issues.some((issue) => issue.field.startsWith('palette.'))) return issues;

  const numeric = (
    field: string,
    value: number,
    bounds: { readonly min: number; readonly max: number },
    label: string,
  ) => {
    if (!Number.isFinite(value) || value < bounds.min || value > bounds.max) {
      issues.push({
        severity: 'error',
        field,
        message: `${label} must be between ${bounds.min} and ${bounds.max}.`,
      });
    }
  };
  numeric('typography.fontSize', definition.typography.fontSize, THEME_LIMITS.fontSize, 'Font size');
  numeric('shape.radius', definition.shape.radius, THEME_LIMITS.radius, 'Corner radius');
  numeric(
    'shape.controlHeight',
    definition.shape.controlHeight,
    THEME_LIMITS.controlHeight,
    'Control height',
  );
  numeric('shape.lineWidth', definition.shape.lineWidth, THEME_LIMITS.lineWidth, 'Border width');

  const { palette, mode } = definition;
  const ratio = (foreground: string) => contrastRatio(foreground, palette.surface);

  const textRatio = ratio(palette.text);
  if (textRatio < THEME_CONTRAST.text) {
    issues.push({
      severity: 'warning',
      field: 'palette.text',
      message: `Body text has ${textRatio.toFixed(1)}:1 contrast on the panel surface; WCAG AA wants ${THEME_CONTRAST.text}:1.`,
    });
  }
  const secondaryRatio = ratio(palette.textSecondary);
  if (secondaryRatio < THEME_CONTRAST.secondary) {
    issues.push({
      severity: 'warning',
      field: 'palette.textSecondary',
      message: `Secondary text has ${secondaryRatio.toFixed(1)}:1 contrast on the panel surface; ${THEME_CONTRAST.secondary}:1 is the floor for labels.`,
    });
  }
  const primaryRatio = ratio(palette.primary);
  if (primaryRatio < THEME_CONTRAST.ui) {
    issues.push({
      severity: 'warning',
      field: 'palette.primary',
      message: `The accent has ${primaryRatio.toFixed(1)}:1 contrast on the panel surface, so focus rings and active states will be hard to see.`,
    });
  }
  if (contrastRatio(palette.surface, palette.background) < 1.05) {
    issues.push({
      severity: 'warning',
      field: 'palette.surface',
      message: 'Panels are the same tone as the page, so panel edges will disappear.',
    });
  }

  const backgroundLuminance = relativeLuminance(palette.background);
  if (mode === 'dark' && backgroundLuminance > 0.4) {
    issues.push({
      severity: 'warning',
      field: 'mode',
      message:
        'A light background with dark mode selected gives washed-out derived colours — switch the mode to light.',
    });
  }
  if (mode === 'light' && backgroundLuminance < 0.2) {
    issues.push({
      severity: 'warning',
      field: 'mode',
      message:
        'A dark background with light mode selected gives washed-out derived colours — switch the mode to dark.',
    });
  }

  return issues;
}

export const themeHasErrors = (definition: ThemeDefinition): boolean =>
  themeIssues(definition).some((issue) => issue.severity === 'error');

/**
 * Reads a stored or imported theme, rejecting anything malformed.
 *
 * Same discipline as the protocol library: a half-formed theme that survived an
 * upgrade must not brick the shell's first paint, so it is dropped rather than
 * patched with guesses.
 */
export function normalizeThemeDefinition(value: unknown): ThemeDefinition | null {
  if (!isRecord(value)) return null;

  const id = typeof value.id === 'string' ? themeSlug(value.id) : null;
  const name = typeof value.name === 'string' ? value.name.trim() : '';
  if (!id || !name) return null;

  const mode = value.mode === 'light' ? 'light' : value.mode === 'dark' ? 'dark' : null;
  if (!mode) return null;
  const density = THEME_DENSITIES.find((entry) => entry === value.density);
  if (!density) return null;

  if (!isRecord(value.palette)) return null;
  const palette: Partial<ThemePalette> = {};
  for (const key of PALETTE_KEYS) {
    const color = normalizeHex(value.palette[key]);
    if (!color) return null;
    palette[key] = color;
  }

  const typographyRaw = isRecord(value.typography) ? value.typography : {};
  const shapeRaw = isRecord(value.shape) ? value.shape : {};

  const definition: ThemeDefinition = {
    id,
    name,
    ...(typeof value.description === 'string' && value.description.trim()
      ? { description: value.description.trim() }
      : {}),
    ...(typeof value.basedOn === 'string' && value.basedOn.trim()
      ? { basedOn: themeSlug(value.basedOn) }
      : {}),
    mode,
    density,
    palette: palette as ThemePalette,
    typography: {
      fontFamily: text(typographyRaw.fontFamily, DEFAULT_TYPOGRAPHY.fontFamily),
      monoFamily: text(typographyRaw.monoFamily, DEFAULT_TYPOGRAPHY.monoFamily),
      fontSize: bounded(typographyRaw.fontSize, THEME_LIMITS.fontSize, DEFAULT_TYPOGRAPHY.fontSize),
    },
    shape: {
      radius: bounded(shapeRaw.radius, THEME_LIMITS.radius, DEFAULT_SHAPE.radius),
      controlHeight: bounded(shapeRaw.controlHeight, THEME_LIMITS.controlHeight, DEFAULT_SHAPE.controlHeight),
      lineWidth: bounded(shapeRaw.lineWidth, THEME_LIMITS.lineWidth, DEFAULT_SHAPE.lineWidth),
    },
  };

  return themeHasErrors(definition) ? null : definition;
}

export function serializeTheme(definition: ThemeDefinition): string {
  return JSON.stringify({ kind: 'edvformal-theme', version: 1, theme: definition }, null, 2);
}

export type ThemeParseResult = { ok: true; theme: ThemeDefinition } | { ok: false; error: string };

export function parseThemeFile(content: string): ThemeParseResult {
  let value: unknown;
  try {
    value = JSON.parse(content);
  } catch (error) {
    return {
      ok: false,
      error: `Not valid JSON: ${error instanceof Error ? error.message : 'parse failed'}`,
    };
  }
  // Accept both the wrapped export format and a bare definition, so a theme
  // copied out of the gallery's JSON view imports without hand-editing.
  const candidate = isRecord(value) && isRecord(value.theme) ? value.theme : value;
  const theme = normalizeThemeDefinition(candidate);
  return theme ? { ok: true, theme } : { ok: false, error: 'This file is not a usable theme definition.' };
}

export const DEFAULT_TYPOGRAPHY: ThemeTypography = {
  fontFamily: "'Inter', 'Segoe UI', system-ui, -apple-system, sans-serif",
  monoFamily: "'JetBrains Mono', 'SF Mono', Menlo, Consolas, monospace",
  fontSize: 13,
};

export const DEFAULT_SHAPE: ThemeShape = {
  radius: 6,
  controlHeight: 30,
  lineWidth: 1,
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function text(value: unknown, fallback: string): string {
  return typeof value === 'string' && value.trim() ? value.trim() : fallback;
}

function bounded(
  value: unknown,
  bounds: { readonly min: number; readonly max: number },
  fallback: number,
): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return fallback;
  return Math.max(bounds.min, Math.min(bounds.max, Math.round(value)));
}
