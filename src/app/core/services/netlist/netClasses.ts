import type { YosysNetlist } from '../../domain/models/netlist';

/**
 * The rendered SVG's `net_<id>` class for each named signal, if it has one.
 *
 * `netlistsvg` numbers each net's CSS class after the bit ids of whatever
 * wire it ends up as (see `drawModule.js` — a single bit becomes `net_6`, a
 * joined multi-bit bus becomes `net_2,3,4,5`), and both a boundary port's
 * own stub wire and an internal named wire carry exactly that signal's own
 * `bits` array as that id. So the class can be computed directly from the
 * same netlist already used to render the diagram, with no need to inspect
 * the rendered DOM.
 *
 * `signalNames` is checked against ports first and internal `netnames`
 * second — a property names an internal wire (`wr_valid`, `rptr`, ...) at
 * least as often as a top-level port (`clk`, `rst_n`), and restricting this
 * to ports alone meant most of a typical property's own signals never got
 * highlighted at all.
 */
export function netClassesForSignals(
  netlist: YosysNetlist,
  signalNames: readonly string[],
): readonly string[] {
  const classes: string[] = [];
  for (const module of Object.values(netlist.modules)) {
    for (const name of signalNames) {
      const bits = module.ports[name]?.bits ?? module.netnames?.[name]?.bits;
      if (bits) classes.push(`net_${bits.join(',')}`);
    }
  }
  return classes;
}

/**
 * `net_<id>` class for *every* wire in the netlist — ports, named internal
 * wires, and the unnamed ones yosys generates for a gate's output (`$0y`,
 * `$25y`, ...).
 *
 * `netClassesForSignals` only lights up wires whose HDL name literally
 * appears in a property's SVA text, which is why the highlight visibly
 * stops dead at the first gate or mux it reaches: a gate's inputs and
 * output are each a *different* net, and none of them are named in the
 * property text, so none of them get a class. Highlighting this instead
 * traces the whole causal path — every net a scoped netlist contains is,
 * by construction, part of the yosys-computed cone of influence around the
 * property's own signals (see `build_property_netlist`'s `select ... %ci*`),
 * so lighting all of them shows the full backward flow through every gate,
 * not just the literally-named wires.
 *
 * Only meaningful when the netlist is actually scoped (`PropertyNetlist.scoped`)
 * — call sites are expected to check that first, since on an unscoped
 * whole-module dump this would just highlight the entire diagram.
 */
export function allNetClasses(netlist: YosysNetlist): readonly string[] {
  const classes: string[] = [];
  for (const module of Object.values(netlist.modules)) {
    for (const port of Object.values(module.ports)) classes.push(`net_${port.bits.join(',')}`);
    for (const net of Object.values(module.netnames ?? {})) classes.push(`net_${net.bits.join(',')}`);
  }
  return classes;
}

/**
 * The reverse of `netClassesForSignals`: every `net_<id>` class that *does*
 * have a real HDL name, mapped back to it.
 *
 * This is the one piece edvformal_ui's netlist model was missing relative to
 * Edva_ui's (the Angular/Electron sibling app's) `RtlSchematicLogicPin.net`
 * field — there, every pin already carries the real signal name wired to
 * it, resolved once server-side. Here the same information exists in the
 * fetched netlist (`ports`/`netnames`), just never inverted into a
 * class → name lookup — so a rendered pin like a `$aldff` cell's `AD` or
 * `ALOAD` had no way to show what it's actually connected to. A class with
 * no entry here is a wire yosys generated with no HDL name of its own
 * (an auto `$25y`-style intermediate) — genuinely unnamed, not a lookup gap.
 */
export function netNamesByClass(netlist: YosysNetlist): ReadonlyMap<string, string> {
  const names = new Map<string, string>();
  for (const module of Object.values(netlist.modules)) {
    for (const [name, port] of Object.entries(module.ports)) {
      names.set(`net_${port.bits.join(',')}`, name);
    }
    for (const [name, net] of Object.entries(module.netnames ?? {})) {
      if (name.startsWith('$')) continue;
      const cls = `net_${net.bits.join(',')}`;
      if (!names.has(cls)) names.set(cls, name);
    }
  }
  return names;
}
