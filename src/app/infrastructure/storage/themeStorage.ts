import type { ThemeDefinition } from '@core/domain/models';
import { normalizeThemeDefinition } from '@core/services/theme';
import { PreferencesStorage } from './PreferencesStorage';

const storage = new PreferencesStorage('theme');

const ACTIVE_KEY = 'active';
const CUSTOM_KEY = 'custom';

/**
 * The chosen theme and the user's own themes.
 *
 * Every stored theme is re-validated on read: this runs before the first paint,
 * so a theme left half-written by an interrupted upgrade must degrade to "not
 * there" rather than take the shell down with it.
 */
export function loadActiveThemeId(fallback: string): string {
  const value = storage.read<unknown>(ACTIVE_KEY, fallback);
  return typeof value === 'string' && value.trim() ? value : fallback;
}

export function saveActiveThemeId(id: string): void {
  storage.write(ACTIVE_KEY, id);
}

export function loadCustomThemes(): ThemeDefinition[] {
  const value = storage.read<unknown>(CUSTOM_KEY, []);
  if (!Array.isArray(value)) return [];
  return value.flatMap((entry) => {
    const theme = normalizeThemeDefinition(entry);
    return theme ? [theme] : [];
  });
}

export function saveCustomThemes(themes: readonly ThemeDefinition[]): void {
  storage.write(CUSTOM_KEY, themes);
}
