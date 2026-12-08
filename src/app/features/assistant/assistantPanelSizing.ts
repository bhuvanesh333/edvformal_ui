export const DEFAULT_WIDTH = 380;
export const MIN_WIDTH = 280;
// A hard ceiling on top of the dynamic one below — dragging on an enormous
// monitor still shouldn't make the panel absurdly wide.
export const MAX_WIDTH = 720;
// Kept clear of the rail no matter how wide the panel gets, so the routed
// screen behind it never gets squeezed to nothing.
const MIN_SCREEN_WIDTH = 360;

/** Same reasoning as `run-log/runLogPanelSizing.ts`'s `computeMaxHeight` —
 * cap the drag against the viewport's own current width rather than only the
 * fixed ceiling, so a narrow window can't be dragged into crushing the
 * screen behind the panel to nothing. */
export function computeMaxWidth(): number {
  return Math.max(MIN_WIDTH, Math.min(MAX_WIDTH, window.innerWidth - MIN_SCREEN_WIDTH));
}

/** Apply the cap to a chosen width. Kept separate from the choice itself so
 * the operator's dragged width survives a viewport that shrinks and grows
 * back: the chosen value is remembered as intent, and only what's *rendered*
 * is clamped. Writing the clamped value back into state instead would lose
 * the original width for good the first time the window got narrow. */
export function clampWidth(width: number, maxWidth: number): number {
  return Math.min(maxWidth, Math.max(MIN_WIDTH, width));
}
