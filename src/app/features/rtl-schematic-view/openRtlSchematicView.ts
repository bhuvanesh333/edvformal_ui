import { openToolPopup } from '@shared/utils/popupWindow';

/** Fixed window name — repeat opens reuse and navigate this same window
 * instead of piling up a new one per property/signal. */
const RTL_LOGIC_WINDOW_NAME = 'edvformal-rtl-schematic-view';

export interface OpenRtlSchematicViewOptions {
  readonly projectId: string;
  readonly module: string;
  /** Net names to highlight the moment the view opens — a property's SVA
   * references (see `extractSvaSignalNames`), or a single signal's own name. */
  readonly highlightNames?: readonly string[];
  /** Shown as an explicit "Highlighting: X" banner — a property name or a
   * signal name — so a highlight is never left to be inferred from wire
   * colors alone (two properties, or a property and a lone signal, can
   * legitimately highlight the exact same nets). */
  readonly label?: string;
}

/**
 * Opens (or re-highlights, if already open) the RTL Logic View window.
 *
 * Shared by the Properties table's per-property "Schematic View" action and
 * the waveform's per-signal "Go to RTL", so the two can never drift apart —
 * same window, same URL-plus-postMessage belt-and-suspenders update.
 * `window.open` on an already-open `RTL_LOGIC_WINDOW_NAME` navigates it to
 * the new URL, which should be enough alone — but that window may take a
 * moment to load the new document, and this click's own `highlightNames`
 * would otherwise only reach it via whatever the URL captured at the
 * instant its `postMessage` listener attaches. Posting it directly is what
 * makes a second click (a different property or signal, same reused
 * window) reliably update the highlight rather than risk it looking
 * "stuck" on the first one's.
 */
export function openRtlSchematicView({
  projectId,
  module,
  highlightNames = [],
  label,
}: OpenRtlSchematicViewOptions): void {
  const url = new URL('/rtl-schematic-view', window.location.origin);
  url.searchParams.set('projectId', projectId);
  url.searchParams.set('module', module);
  if (highlightNames.length > 0) url.searchParams.set('highlight', highlightNames.join(','));
  if (label) url.searchParams.set('property', label);

  const target = openToolPopup(url.toString(), RTL_LOGIC_WINDOW_NAME);
  target?.postMessage(
    { type: 'edvformal:rtl-logic-highlight', signalNames: highlightNames, propertyName: label },
    window.location.origin,
  );
}
