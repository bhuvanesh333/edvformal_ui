import type { YosysNetlist } from '../../domain/models/netlist';

/**
 * `CellPinTransition` — one cell's input-to-output pin pair, mirroring Edva_ui's
 * (the Angular/Electron sibling app's) own `CellPinTransition` type: "how a
 * signal crosses one block, from an input pin to an output pin."
 *
 * edvformal_ui's click-to-highlight used to stop at the exact clicked net —
 * a gate's inputs and output are each a *different* net, so tracing further
 * needed knowing which of a cell's outputs each input actually reaches.
 * Yosys's own cell JSON (`port_directions` + `connections`, already fetched
 * for rendering) has everything needed to build that graph without a
 * second server round-trip: every input pin can affect every output pin of
 * the same cell, except a register/latch's output only reaches its inputs
 * after a clock edge — `sequential` flags that boundary so a trace can
 * still cross it (the cone legitimately spans registers) while marking the
 * far side as "next cycle," not "the same signal, still combinational."
 */
export interface CellPinTransition {
  readonly cellName: string;
  readonly inputClass: string;
  readonly outputClass: string;
  readonly sequential: boolean;
}

/**
 * Yosys's internal cell-type prefixes for registers, latches, and memory
 * ports — every one of these is a real clock-edge (or memory read/write)
 * boundary, not a same-cycle combinational pass-through. A submodule
 * instance (this design's own source, left un-flattened) has a plain
 * module name as its `type` instead, never one of these `$`-prefixed
 * internal types, so it's classified combinational here — correct for a
 * purely-combinational submodule, but a submodule that itself contains
 * registers can't be seen through at this level (the netlist is scoped to
 * one module at a time).
 */
const SEQUENTIAL_CELL_PREFIXES = [
  '$dff',
  '$adff',
  '$aldff',
  '$sdff',
  '$dffsr',
  '$dlatch',
  '$adlatch',
  '$sr',
  '$ff',
  '$mem',
] as const;

export function isSequentialCellType(type: string): boolean {
  return SEQUENTIAL_CELL_PREFIXES.some((prefix) => type.startsWith(prefix));
}

/** Every input→output pin pair, for every cell in the netlist. */
export function buildPinTransitions(netlist: YosysNetlist): readonly CellPinTransition[] {
  const transitions: CellPinTransition[] = [];
  for (const module of Object.values(netlist.modules)) {
    for (const [cellName, cell] of Object.entries(module.cells)) {
      const sequential = isSequentialCellType(cell.type);
      const inputs: (readonly (number | string)[])[] = [];
      const outputs: (readonly (number | string)[])[] = [];
      for (const [port, bits] of Object.entries(cell.connections)) {
        (cell.port_directions[port] === 'output' ? outputs : inputs).push(bits);
      }
      for (const inBits of inputs) {
        for (const outBits of outputs) {
          transitions.push({
            cellName,
            inputClass: `net_${inBits.join(',')}`,
            outputClass: `net_${outBits.join(',')}`,
            sequential,
          });
        }
      }
    }
  }
  return transitions;
}

export interface SignalTrace {
  /** Reachable via a purely combinational path — genuinely the same signal,
   * within the one clock cycle `startClass` itself is in. Includes `startClass`. */
  readonly same: ReadonlySet<string>;
  /** Reachable only by crossing at least one register/latch/memory boundary
   * — a *causally* connected value, but on a different clock cycle. */
  readonly sequential: ReadonlySet<string>;
}

/**
 * Traces every net reachable from `startClass` by walking `transitions` in
 * both directions (an input reaches the same cell's outputs; an output
 * reaches the same cell's inputs) — but the *forward* and *backward* walks
 * are each run direction-pure, then merged, rather than one walk that can
 * switch direction mid-path. Switching mid-path is wrong: arriving at a
 * cell's output and then stepping backward into a *different* one of that
 * same cell's inputs isn't the start signal propagating anywhere — it's a
 * distinct fan-in of the output that has nothing to do with the value that
 * arrived from the start signal. A feedback shape (a mux selecting between
 * "hold" and "load", fed back from the register it drives — exactly a
 * counter/pointer register) makes this concrete: from the load-enable
 * signal, forward-only correctly reaches the mux's output only through the
 * input the signal actually reaches; an interleaved walk would also sneak
 * in through the mux's *other* input (the register's own current value,
 * fed back as "hold") at zero cost, misreporting the register's output as
 * "same cycle" as the enable signal that's only reachable one clock edge
 * later.
 */
function walk(
  startClass: string,
  transitions: readonly CellPinTransition[],
  direction: 'forward' | 'backward',
): ReadonlyMap<string, number> {
  const from = direction === 'forward' ? 'inputClass' : 'outputClass';
  const to = direction === 'forward' ? 'outputClass' : 'inputClass';

  const distance = new Map<string, number>([[startClass, 0]]);
  const queue: string[] = [startClass];
  while (queue.length > 0) {
    const current = queue.shift()!;
    const currentDistance = distance.get(current)!;
    for (const t of transitions) {
      if (t[from] !== current) continue;
      const candidate = currentDistance + (t.sequential ? 1 : 0);
      const known = distance.get(t[to]);
      if (known === undefined || candidate < known) {
        distance.set(t[to], candidate);
        queue.push(t[to]);
      }
    }
  }
  return distance;
}

export function traceSignal(startClass: string, transitions: readonly CellPinTransition[]): SignalTrace {
  const forward = walk(startClass, transitions, 'forward');
  const backward = walk(startClass, transitions, 'backward');

  const merged = new Map<string, number>();
  for (const [cls, d] of forward) merged.set(cls, d);
  for (const [cls, d] of backward) {
    const known = merged.get(cls);
    if (known === undefined || d < known) merged.set(cls, d);
  }

  const same = new Set<string>();
  const sequential = new Set<string>();
  for (const [cls, d] of merged) (d === 0 ? same : sequential).add(cls);
  return { same, sequential };
}
