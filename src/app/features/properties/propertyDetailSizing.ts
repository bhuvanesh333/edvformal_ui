import type { ParallelFcvMode } from '@core/domain/models';

/** The width Property Detail opens at, before any drag — the same fixed size
 * the panel had when it wasn't resizable at all. */
export const DEFAULT_WIDTH = 340;
/** Extraction mode's detail table has two full-width value columns
 * (expected/actual, each able to hold a whole boolean expression) next to
 * the field-name column, so it starts wider — 340 left them cramped and
 * wrapping onto several lines each. */
export const EXTRACTION_DEFAULT_WIDTH = 520;
/** Narrow enough to get the panel out of the way, still wide enough for the
 * KeyValueList's own label/value pair to sit on one line. */
export const MIN_WIDTH = 260;
// A hard ceiling on top of the dynamic one below — dragging on an enormous
// monitor still shouldn't make the panel absurdly wide.
export const MAX_WIDTH = 760;
// Kept clear for the properties table (and the nav rail beside it) no matter
// how wide the panel gets, so the table it exists to annotate never gets
// squeezed down to its scrollbars.
const MIN_TABLE_WIDTH = 560;

/** Same reasoning as `assistant/assistantPanelSizing.ts`'s own
 * `computeMaxWidth` — cap the drag against the viewport's current width
 * rather than only the fixed ceiling, so a narrow window can't be dragged
 * into crushing the table beside the panel to nothing. */
export function computeMaxWidth(): number {
  return Math.max(MIN_WIDTH, Math.min(MAX_WIDTH, window.innerWidth - MIN_TABLE_WIDTH));
}

export function clampWidth(width: number, maxWidth = computeMaxWidth()): number {
  return Math.min(maxWidth, Math.max(MIN_WIDTH, width));
}

/** What the panel opens at for a mode the operator has never resized it in. */
export function defaultWidthFor(fcvMode: ParallelFcvMode | undefined): number {
  return fcvMode === 'extraction' ? EXTRACTION_DEFAULT_WIDTH : DEFAULT_WIDTH;
}
