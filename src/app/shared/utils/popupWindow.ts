/**
 * `window.open(url, name)` with no third argument opens a plain browser TAB
 * in most modern browsers — visually indistinguishable from any other tab,
 * and (per operator reports) less reliable at both getting `.focus()`'d back
 * to and staying anchored to the tab that actually opened it. Passing a
 * non-empty features string is what tells the browser this is a genuine
 * popup *window* instead: its own OS-level window, clearly a child of
 * whichever tab spawned it, and one browsers are far more consistent about
 * raising to the front on a `.focus()` call.
 *
 * `noopener`/`noreferrer` are deliberately never in here — the Schematic
 * View and RTL Logic View rely on `window.opener` staying set (see
 * `openRtlSchematicView.ts`) to relay highlight requests back to the window
 * that opened them; setting either would sever that link entirely.
 */
export const TOOL_POPUP_FEATURES = 'width=1440,height=900,resizable=yes,scrollbars=yes';

/** Opens (or, for an already-open `name`, re-navigates and re-focuses) a
 * tool popup window — the Schematic View or RTL Logic View. The CEX/trace
 * viewer used to be one of these too, but now opens as an in-app `CexPanel`
 * instead (see `RealPropertiesTable`'s `openCex`) — no separate window at
 * all, which sidesteps the cross-window focus problems this helper's
 * `TOOL_POPUP_FEATURES` was tuned for. */
export function openToolPopup(url: string, name: string): Window | null {
  return window.open(url, name, TOOL_POPUP_FEATURES);
}
