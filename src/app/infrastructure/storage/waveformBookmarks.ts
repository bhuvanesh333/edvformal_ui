import type { WaveformBookmark } from '@core/domain/models/waveform';
import { PreferencesStorage } from './PreferencesStorage';

const storage = new PreferencesStorage('waveform-bookmarks');

/**
 * Bookmarks, persisted per dump.
 *
 * Keyed by source name so reopening the same file restores its bookmarks while
 * a different dump starts clean. Kept format-compatible with Edva_ui's
 * `edva.waveform.bookmarks.v1` records, and validated on read because a hand-
 * edited or truncated entry must not break the viewer's boot.
 */
export function loadBookmarks(sourceKey: string): WaveformBookmark[] {
  const value = storage.read<unknown>(sourceKey, []);
  if (!Array.isArray(value)) return [];
  return value.filter(isBookmark);
}

export function saveBookmarks(sourceKey: string, bookmarks: readonly WaveformBookmark[]): void {
  storage.write(sourceKey, bookmarks);
}

function isBookmark(value: unknown): value is WaveformBookmark {
  if (typeof value !== 'object' || value === null) return false;
  const record = value as Record<string, unknown>;

  return (
    typeof record.id === 'string' &&
    typeof record.time === 'string' &&
    /^\d+$/.test(record.time) &&
    typeof record.label === 'string' &&
    typeof record.annotation === 'string' &&
    typeof record.color === 'string'
  );
}
