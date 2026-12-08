export const DEFAULT_HEIGHT = 240;
export const MIN_HEIGHT = 120;
// A hard ceiling on top of the dynamic one below — dragging on an enormous
// monitor still shouldn't make the panel absurdly tall.
export const MAX_HEIGHT = 640;
// Kept clear above the title bar/toolbar/status bar no matter how tall the
// panel gets, so the workspace (and everything below the panel) never gets
// squeezed to nothing — which is what let the panel grow past the bottom of
// the shell and crowd out the status bar instead of stopping short of it.
const MIN_WORKSPACE_HEIGHT = 160;

/** The room available for the panel: viewport height minus every other
 * fixed-height chrome element (whether or not it's currently shown — a
 * conservative estimate is fine here, it only ever makes the cap a little
 * smaller than strictly necessary) and the workspace's own reserved minimum.
 * Read from the same CSS custom properties the shell's own layout uses,
 * rather than duplicating their pixel values here where they could drift. */
export function computeMaxHeight(): number {
  const root = getComputedStyle(document.documentElement);
  const cssNumber = (name: string, fallback: number): number => {
    const value = Number.parseFloat(root.getPropertyValue(name));
    return Number.isFinite(value) ? value : fallback;
  };
  const reserved =
    cssNumber('--edv-title-bar-height', 34) +
    cssNumber('--edv-toolbar-height', 44) +
    cssNumber('--edv-status-bar-height', 28) +
    MIN_WORKSPACE_HEIGHT;
  return Math.max(MIN_HEIGHT, Math.min(MAX_HEIGHT, window.innerHeight - reserved));
}

/** Apply the cap to a chosen height — the counterpart to
 * `assistant/assistantPanelSizing.ts`'s `clampWidth`, and for the same
 * reason: the operator's dragged height is kept as intent and clamped only
 * at render, so a viewport that shrinks and grows back restores it. */
export function clampHeight(height: number, maxHeight: number): number {
  return Math.min(maxHeight, Math.max(MIN_HEIGHT, height));
}
