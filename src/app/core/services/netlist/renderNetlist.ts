import ELK, { type ElkNode } from 'elkjs/lib/elk.bundled';
import { FlatModule } from 'netlistsvg/built/FlatModule';
import Skin from 'netlistsvg/built/Skin';
import { buildElkGraph } from 'netlistsvg/built/elkGraph';
import drawModule from 'netlistsvg/built/drawModule';
import onml from 'onml';
import type { YosysNetlist } from '../../domain/models/netlist';
import { friendlyCellLabels } from './friendlyCellLabels';

const elk = new ELK();

const escapeRegExp = (value: string): string => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const escapeXmlText = (value: string): string => value.replace(/&/g, '&amp;').replace(/</g, '&lt;');

/** Must match the className the rendered SVG is injected into (`SchematicCanvas.tsx`). */
const CANVAS_SCOPE_SELECTOR = '.schematic-canvas';

/**
 * Scopes every selector in the skin's embedded `<style>` block under
 * `CANVAS_SCOPE_SELECTOR`.
 *
 * netlistsvg's default skin ships bare, document-wide selectors — `svg {
 * fill: none }`, `text { fill: #000; ... }` — written assuming its output is
 * the only SVG on the page. A `<style>` element applies globally no matter
 * where it's nested in the DOM (it isn't scoped to its parent subtree), so
 * injecting that string as-is via `innerHTML` silently overrode every SVG
 * icon elsewhere on the page (e.g. antd's Zoom In/Out buttons rendering
 * with no visible glyph, since `fill: none` beat their own `fill="currentColor"`
 * attribute in the cascade).
 */
export function scopeEmbeddedStyles(svg: string, scopeSelector: string): string {
  return svg.replace(/<style>([\s\S]*?)<\/style>/, (_match, css: string) => {
    const scoped = css.replace(/([^{}]+)\{([^{}]*)\}/g, (_rule, selectors: string, body: string) => {
      const scopedSelectors = selectors
        .split(',')
        .map((selector) => `${scopeSelector} ${selector.trim()}`)
        .join(', ');
      return `${scopedSelectors} {${body}}`;
    });
    return `<style>${scoped}</style>`;
  });
}

/**
 * Swaps each generic-box cell's raw yosys type label (`$aldff`) for its
 * real signal name, where one was found. Only touches labels still showing
 * a raw `$`-prefixed type — a cell that already renders with its own name
 * (e.g. a named port) is left alone.
 */
function applyFriendlyCellLabels(svg: string, labels: ReadonlyMap<string, string>): string {
  let result = svg;
  for (const [cellName, friendlyName] of labels) {
    const pattern = new RegExp(
      `(class="nodelabel cell_${escapeRegExp(cellName)}"[^>]*>)\\$[A-Za-z0-9_]+(</text>)`,
    );
    result = result.replace(pattern, `$1${escapeXmlText(friendlyName)}$2`);
  }
  return result;
}

/**
 * Lays out and draws a Yosys-shaped netlist as an SVG string.
 *
 * This is `netlistsvg`'s own `render()` (see its `built/index.js`),
 * reassembled from its individual pieces rather than imported directly:
 * that entry point itself `require`s `elkjs`'s default (Node-oriented) build,
 * which fails to bundle for the browser. Calling the same pieces with our
 * own already-browser-safe `elkjs/lib/elk.bundled` ELK instance sidesteps
 * that without forking or patching the dependency.
 *
 * `netlist` is cloned before use: `FlatModule`/`Cell` hold the *same* array
 * references from the netlist's `connections`/`bits`, and `addConstants()`
 * mutates them in place (replacing a `"0"`/`"1"` constant string with a new
 * net id) — harmless for a plain object, but `netlist` here is normally an
 * RTK Query cache value, which Redux deep-freezes in development, so that
 * in-place write throws (`TypeError: 0 is read-only`) the first time a real
 * netlist actually contains a tied-off constant bit.
 */
export function renderNetlist(skinData: string, netlist: YosysNetlist): Promise<string> {
  Skin.skin = onml.p(skinData);
  const layoutProps = Skin.getProperties();

  const flatModule = new FlatModule(structuredClone(netlist));
  if (layoutProps.constants !== false) flatModule.addConstants();
  if (layoutProps.splitsAndJoins !== false) flatModule.addSplitsJoins();
  flatModule.createWires();

  const kgraph = buildElkGraph(flatModule) as ElkNode;
  const labels = friendlyCellLabels(netlist);
  return elk
    .layout(kgraph, {
      layoutOptions: layoutProps.layoutEngine as Record<string, string>,
    })
    .then((graph) => applyFriendlyCellLabels(drawModule(graph, flatModule), labels))
    .then((svg) => scopeEmbeddedStyles(svg, CANVAS_SCOPE_SELECTOR));
}
