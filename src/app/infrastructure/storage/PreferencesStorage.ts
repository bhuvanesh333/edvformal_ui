const STORAGE_PREFIX = 'edvformal:';

/** A plain `{}` object, not an array, `null`, or a primitive — the shape
 * `read` shallow-merges onto its fallback rather than trusting outright. */
function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/**
 * Namespaced, failure-tolerant `localStorage` wrapper.
 *
 * Private-browsing modes and storage quotas make `localStorage` throw; user
 * preferences must never be the reason the app fails to boot, so every access
 * degrades to the fallback.
 */
export class PreferencesStorage {
  constructor(private readonly namespace: string) {}

  read<T>(key: string, fallback: T): T {
    try {
      const raw = window.localStorage.getItem(this.key(key));
      if (raw === null) return fallback;
      const parsed: unknown = JSON.parse(raw);
      // A record saved before a field existed (e.g. `chrome-visibility` from
      // before `hiddenExplorerPaths`) has no key for it at all — parsing it
      // verbatim would leave that field `undefined` forever, not merely
      // "reset to default" once. Only object-shaped values get this
      // treatment: a string/array/primitive fallback (e.g. a renderer
      // preference) means the whole value IS the preference, not a bag of
      // fields to fill in.
      if (isPlainObject(fallback) && isPlainObject(parsed)) {
        return { ...fallback, ...parsed };
      }
      return parsed as T;
    } catch {
      return fallback;
    }
  }

  write<T>(key: string, value: T): void {
    try {
      window.localStorage.setItem(this.key(key), JSON.stringify(value));
    } catch {
      // Quota exceeded or storage disabled — preferences are best-effort.
    }
  }

  remove(key: string): void {
    try {
      window.localStorage.removeItem(this.key(key));
    } catch {
      // Ignored, same rationale as `write`.
    }
  }

  private key(key: string): string {
    return `${STORAGE_PREFIX}${this.namespace}:${key}`;
  }
}

export const settingsStorage = new PreferencesStorage('settings');
export const shellStorage = new PreferencesStorage('shell');
