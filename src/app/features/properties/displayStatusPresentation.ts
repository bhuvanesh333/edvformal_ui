import type { ParallelDisplayStatus } from '@core/domain/models';

/** Label, glyph and tag colour per verdict (React `DISPLAY_STATUS_PRESENTATION`). */
export const DISPLAY_STATUS_PRESENTATION: Readonly<
  Record<ParallelDisplayStatus, { label: string; glyph: string; color: string }>
> = {
  proven: { label: 'Proven', glyph: '●', color: 'success' },
  falsified: { label: 'Falsified', glyph: '◆', color: 'error' },
  reachable: { label: 'Reachable', glyph: '●', color: 'success' },
  unreachable: { label: 'Unreachable', glyph: '◆', color: 'error' },
  // Not a verdict — the tag renders a spinner instead of the glyph.
  running: { label: 'Running', glyph: '◌', color: 'processing' },
};
