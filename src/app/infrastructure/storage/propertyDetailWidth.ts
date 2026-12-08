import { PreferencesStorage } from './PreferencesStorage';

const storage = new PreferencesStorage('properties');

const KEY = 'detail-width';

/**
 * How wide the operator last dragged the Properties screen's detail panel.
 *
 * Persisted rather than held in the screen's own state: the panel is resized
 * to suit a monitor and a way of working, not one visit to the screen, so
 * having to redo the drag after every navigation (let alone every reload)
 * would make the handle more annoying than the fixed width it replaced.
 *
 * Not keyed by project or mode — it's a property of the operator's screen,
 * and the same drag applies whichever project is open. `null` means "never
 * dragged", which is what lets each app mode keep its own sensible default
 * (see `defaultWidthFor`) until the operator overrides it.
 */
export function loadPropertyDetailWidth(): number | null {
  const value = storage.read<unknown>(KEY, null);
  // Anything other than a real, positive number (a hand-edited entry, a
  // value written by a future version with a different shape) is treated as
  // "never dragged" rather than trusted into the layout. Clamping is the
  // caller's job — the viewport it has to fit is only known at render.
  return typeof value === 'number' && Number.isFinite(value) && value > 0 ? value : null;
}

export function savePropertyDetailWidth(width: number): void {
  storage.write(KEY, Math.round(width));
}
