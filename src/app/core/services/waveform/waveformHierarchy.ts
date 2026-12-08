import type { VcdSignal } from '../../domain/models/vcd';
import type { HierarchyRow, SignalGroup, WaveformTrack } from '../../domain/models/waveform';
import { busBaseName, busBitNumbers } from './signalValues';

/**
 * Flattens the design into the rows the hierarchy browser renders.
 *
 * `revealMatches` forces every scope open — used while a filter is active, so
 * a match buried three scopes deep is visible without the user expanding the
 * path by hand.
 */
export function buildHierarchyRows(
  signals: readonly VcdSignal[],
  expanded: ReadonlySet<string>,
  revealMatches: boolean,
): HierarchyRow[] {
  interface ScopeNode {
    key: string;
    label: string;
    children: Map<string, ScopeNode>;
    signals: VcdSignal[];
  }

  const root: ScopeNode = {
    key: '',
    label: '',
    children: new Map(),
    signals: [],
  };

  for (const signal of signals) {
    let node = root;
    let path = '';

    for (const part of signal.scope.split('.').filter(Boolean)) {
      path = path ? `${path}.${part}` : part;
      let child = node.children.get(part);
      if (!child) {
        child = { key: path, label: part, children: new Map(), signals: [] };
        node.children.set(part, child);
      }
      node = child;
    }
    node.signals.push(signal);
  }

  const rows: HierarchyRow[] = [];

  const visit = (node: ScopeNode, depth: number) => {
    for (const child of [...node.children.values()].sort((a, b) => a.label.localeCompare(b.label))) {
      const isExpanded = revealMatches || expanded.has(child.key);
      rows.push({
        key: child.key,
        label: child.label,
        depth,
        kind: 'scope',
        expanded: isExpanded,
      });
      if (isExpanded) visit(child, depth + 1);
    }

    for (const signal of [...node.signals].sort((a, b) => a.name.localeCompare(b.name))) {
      rows.push({
        key: `signal:${signal.id}`,
        label: signal.width > 1 ? busBaseName(signal.name) : signal.name,
        depth,
        kind: 'signal',
        signal,
      });
    }
  };

  visit(root, 0);
  return rows;
}

/** Top-level scopes, opened by default so the browser is never blank. */
export function defaultExpandedScopes(signals: readonly VcdSignal[]): ReadonlySet<string> {
  return new Set(signals.map((signal) => signal.scope.split('.')[0]).filter(Boolean));
}

/** Signal ids declared in a scope or anywhere beneath it. */
export function signalIdsInScope(signals: readonly VcdSignal[], scopeKey: string): number[] {
  return signals
    .filter((signal) => signal.scope === scopeKey || signal.scope.startsWith(`${scopeKey}.`))
    .map((signal) => signal.id);
}

/**
 * One signal id per name in `names` (case-insensitive), ordered by `names` —
 * opening a counterexample from a specific property seeds the wave with the
 * signals that property actually reads, ahead of "whichever a name happens
 * to also match".
 *
 * Only the first match per name is kept: the same bare name routinely turns
 * up in more than one scope of a hierarchical VCD (a module port and the
 * wire it's bound to, or an unrelated submodule that happens to reuse a
 * common name like `clk`), and adding every one of them just duplicates the
 * same row on the wave rather than surfacing a genuinely different signal.
 *
 * `names` is a best-effort extraction from SVA text (see
 * `extractSvaSignalNames`), not a guarantee every entry corresponds to a
 * real net — one that matches nothing simply contributes no id.
 */
export function selectSignalIdsByName(signals: readonly VcdSignal[], names: readonly string[]): number[] {
  const seen = new Set<number>();
  const result: number[] = [];

  for (const name of names) {
    const lower = name.toLowerCase();
    const match = signals.find((signal) => signal.name.toLowerCase() === lower);
    if (!match || seen.has(match.id)) continue;
    seen.add(match.id);
    result.push(match.id);
  }

  return result;
}

/**
 * Expands the selected signal list into drawn rows.
 *
 * A group that is hidden contributes nothing; a collapsed group contributes
 * nothing but stays in the panel. An expanded bus contributes its vector row
 * followed by one row per declared bit.
 */
export function buildWaveformTracks(
  selected: readonly VcdSignal[],
  expandedBuses: ReadonlySet<number>,
  groups: readonly SignalGroup[] = [],
): WaveformTrack[] {
  const hidden = new Set<number>();
  for (const group of groups) {
    if (!group.visible) for (const id of group.signalIds) hidden.add(id);
  }

  const tracks: WaveformTrack[] = [];

  for (const signal of selected) {
    if (hidden.has(signal.id)) continue;

    tracks.push({
      key: `sig:${signal.id}`,
      signal,
      bit: null,
      vectorIndex: null,
    });

    if (signal.width > 1 && expandedBuses.has(signal.id)) {
      const bits = busBitNumbers(signal);
      bits.forEach((bit, vectorIndex) => {
        tracks.push({
          key: `sig:${signal.id}:bit:${bit}`,
          signal,
          bit,
          vectorIndex,
        });
      });
    }
  }

  return tracks;
}

/** Label for a drawn row: the vector name, or `name[bit]` for one bit. */
export function trackLabel(track: WaveformTrack): string {
  if (track.bit === null) return track.signal.name;
  return `${busBaseName(track.signal.name)}[${track.bit}]`;
}

/**
 * Prefers the vector over its per-bit siblings when a dump declares both.
 *
 * Some writers emit `data[7:0]` alongside `data[7]`…`data[0]`. Showing all nine
 * in the browser is noise, and the vector is what an engineer wants to add.
 */
export function preferVectorSignals(signals: readonly VcdSignal[]): readonly VcdSignal[] {
  const vectorBases = new Set<string>();
  for (const signal of signals) {
    if (signal.width > 1) vectorBases.add(`${signal.scope}.${busBaseName(signal.name)}`);
  }
  if (vectorBases.size === 0) return signals;

  return signals.filter((signal) => {
    if (signal.width > 1) return true;
    const single = /^(.*)\[\s*\d+\s*\]$/.exec(signal.name);
    if (!single) return true;
    return !vectorBases.has(`${signal.scope}.${single[1]}`);
  });
}
