import type { DiagramEdge, PinTransition, TraceDirection } from '../../domain/models/schematic';

/**
 * Signal tracing across the schematic.
 *
 * A trace walks wire-to-wire through blocks, but only through pin pairs the
 * engine says are actually connected — `PinTransition` carries that. When a
 * block has no transition metadata it is treated as an opaque black box and the
 * trace passes through any pin, which is the conservative reading: better to
 * over-report a possible path than to hide a real one.
 *
 * `throughSequential` stops the cone at a register, which is how an engineer
 * asks "what drives this *this* cycle" rather than following the whole design.
 */
export function traceEdges(
  edges: readonly DiagramEdge[],
  selected: DiagramEdge,
  direction: TraceDirection,
  transitions: readonly PinTransition[] = [],
  throughSequential = true,
): Set<string> {
  const traced = new Set<string>([selected.id]);

  const queue = [
    direction === 'upstream'
      ? {
          node: selected.source,
          pin: selected.sourcePinId,
          bits: selected.bits ?? [],
        }
      : {
          node: selected.target,
          pin: selected.targetPinId,
          bits: selected.bits ?? [],
        },
  ];
  const visited = new Set<string>();

  while (queue.length) {
    const current = queue.shift()!;

    // Keyed on pin and bits, not just the node: a bus entering a block on one
    // pin may leave on a different pin than another bus, and collapsing them
    // would merge two unrelated cones.
    const visitKey = `${current.node}:${current.pin ?? ''}:${current.bits.join(',')}`;
    if (visited.has(visitKey)) continue;
    visited.add(visitKey);

    const nodeTransitions = transitions.filter((transition) => transition.nodeId === current.node);
    const allowedPins = nodeTransitions
      .filter((transition) =>
        direction === 'upstream'
          ? transition.outputPinId === current.pin
          : transition.inputPinId === current.pin,
      )
      .filter((transition) => throughSequential || !transition.sequential);

    for (const edge of edges) {
      const matchesNode =
        direction === 'upstream' ? edge.target === current.node : edge.source === current.node;
      if (!matchesNode) continue;

      const edgePin = direction === 'upstream' ? edge.targetPinId : edge.sourcePinId;
      const transition = allowedPins.find((candidate) =>
        direction === 'upstream' ? candidate.inputPinId === edgePin : candidate.outputPinId === edgePin,
      );

      // No metadata means unresolved black-box behaviour. Where metadata does
      // exist, only dependency-approved pins may carry the trace through.
      if (nodeTransitions.length > 0 && !transition) continue;

      const transitionBits = transition
        ? direction === 'upstream'
          ? transition.inputBits
          : transition.outputBits
        : [];

      if (transitionBits.length && edge.bits?.length && !intersects(transitionBits, edge.bits)) {
        continue;
      }

      traced.add(edge.id);
      queue.push(
        direction === 'upstream'
          ? { node: edge.source, pin: edge.sourcePinId, bits: edge.bits ?? [] }
          : { node: edge.target, pin: edge.targetPinId, bits: edge.bits ?? [] },
      );
    }
  }

  return traced;
}

/**
 * A rendered net can fan out into several drawn edges. Starting from every
 * branch makes a wire click behave like selecting one net, rather than only the
 * particular segment under the pointer.
 */
export function traceEdgesForNet(
  edges: readonly DiagramEdge[],
  selected: DiagramEdge,
  direction: TraceDirection,
  transitions: readonly PinTransition[] = [],
  throughSequential = true,
): Set<string> {
  // Two unnamed wires are not necessarily the same net, so an unnamed edge
  // traces alone.
  const seeds = selected.net ? edges.filter((edge) => edge.net === selected.net) : [selected];

  const traced = new Set<string>();
  for (const seed of seeds) {
    for (const id of traceEdges(edges, seed, direction, transitions, throughSequential)) {
      traced.add(id);
    }
  }
  return traced;
}

export function incidentEdges(edges: readonly DiagramEdge[], pinId: string): DiagramEdge[] {
  return edges.filter((edge) => edge.sourcePinId === pinId || edge.targetPinId === pinId);
}

/**
 * Traces from a pin rather than a wire.
 *
 * Every incident edge is a valid starting point, which is what lets the toolbar
 * reverse a trace from an output pin or continue forward from an input pin
 * without losing the selected signal.
 */
export function traceEdgesFromPin(
  edges: readonly DiagramEdge[],
  pinId: string,
  direction: TraceDirection,
  transitions: readonly PinTransition[] = [],
  throughSequential = true,
): Set<string> {
  const traced = new Set<string>();
  for (const seed of incidentEdges(edges, pinId)) {
    for (const id of traceEdges(edges, seed, direction, transitions, throughSequential)) {
      traced.add(id);
    }
  }
  return traced;
}

export function traceEdgesFromPinBothDirections(
  edges: readonly DiagramEdge[],
  pinId: string,
  transitions: readonly PinTransition[] = [],
  throughSequential = true,
): Set<string> {
  return new Set([
    ...traceEdgesFromPin(edges, pinId, 'upstream', transitions, throughSequential),
    ...traceEdgesFromPin(edges, pinId, 'downstream', transitions, throughSequential),
  ]);
}

/**
 * Every wire directly touching one block — a one-click "what does this
 * connect to", as opposed to `traceEdgesFromPinBothDirections`'s full signal
 * cone through combinational logic. No walking, no transitions: just the
 * block's own incident edges.
 */
export function edgesTouchingNode(edges: readonly DiagramEdge[], nodeId: string): Set<string> {
  return new Set(
    edges.filter((edge) => edge.source === nodeId || edge.target === nodeId).map((edge) => edge.id),
  );
}

/**
 * Every pin that drives more than one wire — a fanout point, drawn with a
 * filled junction dot rather than the usual hollow pin marker. Each of
 * `_build_connections`'s per-(driver,load) edges leaves from the exact same
 * driver pin coordinate, so that shared point *is* where the branch
 * happens, even though the routed paths only actually diverge further out.
 */
export function fanoutSourcePinIds(edges: readonly DiagramEdge[]): ReadonlySet<string> {
  const counts = new Map<string, number>();
  for (const edge of edges) {
    if (!edge.sourcePinId) continue;
    counts.set(edge.sourcePinId, (counts.get(edge.sourcePinId) ?? 0) + 1);
  }
  const fanout = new Set<string>();
  for (const [pinId, count] of counts) {
    if (count > 1) fanout.add(pinId);
  }
  return fanout;
}

export function intersects(left: readonly string[], right: readonly string[]): boolean {
  const set = new Set(left);
  return right.some((bit) => set.has(bit));
}

export function intersectBits(...groups: readonly (readonly string[])[]): string[] {
  if (groups.length === 0) return [];

  return groups.reduce<string[]>(
    (accumulated, group) => {
      const set = new Set(group);
      return accumulated.filter((bit) => set.has(bit));
    },
    [...groups[0]],
  );
}
