import type { YosysNetlist } from '../../domain/models/netlist';

/**
 * Real signal name for each cell the rendering skin has no dedicated icon
 * for, keyed by cell name.
 *
 * `netlistsvg`'s bundled skin only has templates for a handful of cell
 * types (plain `$dff`, `$add`, `$mux`, ...) — anything else (every
 * async-reset flop `proc` emits, since this skin predates `$aldff`/`$adff`)
 * falls back to a generic box labeled with the raw yosys cell type
 * (`$aldff`) rather than anything recognizable. The actual register or wire
 * it represents has a real name in `netnames` — found here by matching the
 * cell's own output bits against each net's bit ids — so that name can be
 * swapped in for the type text after rendering.
 */
export function friendlyCellLabels(netlist: YosysNetlist): ReadonlyMap<string, string> {
  const labels = new Map<string, string>();

  for (const module of Object.values(netlist.modules)) {
    const netnames = module.netnames ?? {};

    for (const [cellName, cell] of Object.entries(module.cells)) {
      const outputBits = new Set(
        Object.entries(cell.connections)
          .filter(([port]) => cell.port_directions[port] === 'output')
          .flatMap(([, bits]) => bits)
          .map(String),
      );
      if (outputBits.size === 0) continue;

      const match = Object.entries(netnames).find(
        ([name, net]) => !name.startsWith('$') && net.bits.some((bit) => outputBits.has(String(bit))),
      );
      if (match) labels.set(cellName, match[0]);
    }
  }

  return labels;
}
