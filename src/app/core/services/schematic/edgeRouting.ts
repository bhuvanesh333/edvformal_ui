import type { DiagramEdge, DiagramLayout, DiagramNode } from '../../domain/models/schematic';

/** Vertical gap between the routing channels of wires sharing two blocks. */
const CHANNEL_SPACING = 12;
/** How far a wire runs straight out of a block before it may turn. */
const SIDE_STUB = 18;
/** Clearance between a block and a wire looping back around it. */
const DETOUR_GAP = 24;
/** Clearance below a block a bottom-entry pin's wire passes at before
 * turning back up into it — clear of the block itself, so the approach
 * never crosses back through it. */
const BOTTOM_ENTRY_GAP = 16;

interface EdgeRouting {
  readonly sourceSlot: number;
  readonly sourceCount: number;
  readonly targetSlot: number;
  readonly targetCount: number;
  readonly channelSlot: number;
  readonly channelCount: number;
  /** Whether channelSlot/channelCount came from the diagram-wide interval
   * colouring rather than a same-pair fallback — see the offset formula in
   * `orthogonalPath` for why this changes how the slot becomes an offset. */
  readonly channelGlobal: boolean;
}

/** Fallback for a wire with no routing information: one centred lane. */
const SINGLE_LANE: EdgeRouting = {
  sourceSlot: 0,
  sourceCount: 1,
  targetSlot: 0,
  targetCount: 1,
  channelSlot: 0,
  channelCount: 1,
  channelGlobal: false,
};

/**
 * Assigns every wire its own attachment slot on each block and its own vertical
 * channel between them.
 *
 * Without this, wires joining the same two blocks resolve to identical
 * centre-to-centre paths and stack up as a single line — the schematic looks
 * like one wire where the design has eight.
 *
 * The middle channel itself is assigned *globally*, not just within a pair
 * sharing both blocks: two wires between entirely different blocks can
 * still cross the same horizontal stretch of the diagram, and without any
 * coordination between them they're just as likely to land on the same
 * middle-jog X and draw as one continuous line as two wires sharing an
 * endpoint would. `nodes` is what makes that possible — the same interval
 * (`sourceX`..`targetX`) `orthogonalPath` will route through — so pass it
 * whenever it's available; omitting it falls back to the old per-pair-only
 * behavior.
 */
export function edgeRoutings(
  edges: readonly DiagramEdge[],
  nodes: readonly DiagramNode[] = [],
): Map<string, EdgeRouting> {
  const outgoing = new Map<string, string[]>();
  const incoming = new Map<string, string[]>();
  const pairs = new Map<string, string[]>();

  const push = (bucket: Map<string, string[]>, key: string, edgeId: string) => {
    const existing = bucket.get(key);
    if (existing) existing.push(edgeId);
    else bucket.set(key, [edgeId]);
  };

  for (const edge of edges) {
    push(outgoing, edge.source, edge.id);
    push(incoming, edge.target, edge.id);
    push(pairs, `${edge.source} ${edge.target}`, edge.id);
  }

  const globalChannels = globalChannelSlots(edges, nodes);

  const routings = new Map<string, EdgeRouting>();
  for (const edge of edges) {
    const fromSource = outgoing.get(edge.source) ?? [];
    const toTarget = incoming.get(edge.target) ?? [];
    const pair = pairs.get(`${edge.source} ${edge.target}`) ?? [];
    const global = globalChannels.slots.get(edge.id);

    routings.set(edge.id, {
      sourceSlot: fromSource.indexOf(edge.id),
      sourceCount: fromSource.length,
      targetSlot: toTarget.indexOf(edge.id),
      targetCount: toTarget.length,
      channelSlot: global ?? pair.indexOf(edge.id),
      channelCount: global !== undefined ? globalChannels.laneCount : pair.length,
      channelGlobal: global !== undefined,
    });
  }
  return routings;
}

/**
 * Interval-graph colouring over every downstream wire's own
 * `sourceX`..`targetX` span: sorted by where each span starts, each wire
 * gets the lowest-numbered lane not already occupied by a still-open span.
 * Two wires only ever share a lane once their spans no longer overlap —
 * the same guarantee a channel router gives a busy PCB or VLSI layer.
 *
 * Upstream (loop-back) wires aren't included — that's a rarer, already
 * more elaborate detour shape, and `orthogonalPath` still falls back to the
 * old per-pair channel for those.
 */
function globalChannelSlots(
  edges: readonly DiagramEdge[],
  nodes: readonly DiagramNode[],
): { slots: Map<string, number>; laneCount: number } {
  const nodeById = new Map(nodes.map((node) => [node.id, node]));
  const spans: { id: string; lo: number; hi: number }[] = [];

  for (const edge of edges) {
    const source = nodeById.get(edge.source);
    const target = nodeById.get(edge.target);
    if (!source || !target) continue;
    const sourceX = edgePinX(source, edge.sourcePinId, source.x + source.width);
    const targetX = edgePinX(target, edge.targetPinId, target.x);
    if (targetX > sourceX) spans.push({ id: edge.id, lo: sourceX, hi: targetX });
  }
  spans.sort((a, b) => a.lo - b.lo || a.hi - b.hi);

  const laneEnds: number[] = [];
  const slots = new Map<string, number>();
  for (const span of spans) {
    let lane = laneEnds.findIndex((end) => end <= span.lo);
    if (lane === -1) {
      lane = laneEnds.length;
      laneEnds.push(span.hi);
    } else {
      laneEnds[lane] = span.hi;
    }
    slots.set(span.id, lane);
  }
  return { slots, laneCount: laneEnds.length };
}

/**
 * Turns a global lane number into a middle-jog offset, alternating out from
 * the centre (0, +1, -1, +2, -2, ...) instead of spreading symmetrically
 * across the *total* lane count.
 *
 * The centred formula (still used for the small, same-pair fallback) grows
 * an edge's offset with how many lanes exist *anywhere* in the diagram —
 * fine for a handful of wires sharing one pair of blocks, but wrong once
 * lanes are assigned globally: a wire's own span is often narrow even when
 * some unrelated, densely-overlapping cluster elsewhere in the diagram
 * needed many lanes, and centring on that unrelated total pushed the offset
 * straight past the narrow span's own clamp bound. Two edges landing on
 * different lanes both got clamped down to the very same boundary value —
 * visually merging into one line, exactly the bug this replaces. Zigzagging
 * by the edge's own lane number keeps low lane numbers (the overwhelmingly
 * common case) close to centre regardless of what the rest of the diagram
 * needed.
 */
function zigzagOffset(slot: number): number {
  if (slot === 0) return 0;
  const magnitude = Math.ceil(slot / 2) * CHANNEL_SPACING;
  return slot % 2 === 1 ? magnitude : -magnitude;
}

/** Spreads `count` attachment points evenly down a block's side. */
function slotY(node: DiagramNode, slot: number, count: number): number {
  return node.y + (node.height * (slot + 1)) / (count + 1);
}

/**
 * A pin's own Y, or (when the node carries no pin geometry to look one up
 * by id) a fallback position.
 *
 * A `port` node carries exactly one net — every edge leaving or entering it
 * is the *same* signal fanning out to multiple loads, not several distinct
 * signals that happen to share a block. Spreading those across slots down
 * the port's face (as the cell fallback below still does, for a genuine
 * multi-pin cell with no per-pin geometry) drew a real, single-net fanout
 * — e.g. `clk` reaching six flip-flops — as if it were six unrelated wires
 * leaving from six different points, each then independently routed clear
 * across the diagram to its own target. The wires never actually
 * overlapped, but converging from six adjacent-but-distinct points and
 * immediately diverging at wildly different angles reads as a tangle, not
 * as one clock line branching cleanly. A port's edges all leave from the
 * one point the port actually is.
 */
function edgePinY(node: DiagramNode, pinId: string | undefined, slot: number, count: number): number {
  const pin = node.pins.find((candidate) => candidate.id === pinId);
  if (pin) return node.y + pin.y;
  if (node.kind === 'port') return node.y + node.height / 2;
  return slotY(node, slot, count);
}

/** A pin's own absolute X, falling back to the node's outer edge only for a
 * node with no pin geometry of its own (a port, drawn as a stub spanning
 * its whole allocated width).
 *
 * A cell's drawn shape is inset from its node's full width by the net-name
 * bands on either side (see `nodeBodyBox`) — its pins sit at that inset
 * body edge, not at the node's own outer edge. Connecting a wire to
 * `node.x + node.width` regardless left it running *through* the far
 * band — exactly where that side's net name is printed — well past where
 * the pin marker actually is, instead of stopping at the pin.
 */
function edgePinX(node: DiagramNode, pinId: string | undefined, fallback: number): number {
  const pin = node.pins.find((candidate) => candidate.id === pinId);
  return pin ? node.x + pin.x : fallback;
}

/**
 * A wire into a bottom-entry pin (a mux's `sel`) — dropped straight down (or
 * up) from the driver to a level clear of the target block entirely, across
 * to the pin's own x, then straight up into it from underneath. Never
 * enters the target's own box from any other direction, which is what
 * keeps it from being drawn across the block's face.
 */
function bottomEntryPath(
  sourceX: number,
  sourceY: number,
  target: DiagramNode,
  targetX: number,
  targetY: number,
): string {
  const approachY = target.y + target.height + BOTTOM_ENTRY_GAP;
  return `M ${sourceX} ${sourceY} L ${sourceX} ${approachY} L ${targetX} ${approachY} L ${targetX} ${targetY}`;
}

/**
 * Routes one wire between two blocks.
 *
 * A driver always leaves the right edge and a load always enters the left edge,
 * whatever the blocks' relative positions: dragging a block changes where a
 * wire runs, never which side its pins sit on. The one exception is a
 * bottom-entry pin (see `bottomEntryPath`), which a load only ever is.
 */
export function orthogonalPath(
  edge: DiagramEdge,
  nodes: readonly DiagramNode[],
  routing?: EdgeRouting,
): string {
  const source = nodes.find((node) => node.id === edge.source);
  const target = nodes.find((node) => node.id === edge.target);
  if (!source || !target) return edge.path;

  const lane = routing ?? SINGLE_LANE;
  const sourceX = edgePinX(source, edge.sourcePinId, source.x + source.width);
  const targetX = edgePinX(target, edge.targetPinId, target.x);
  const sourceY = edgePinY(source, edge.sourcePinId, lane.sourceSlot, lane.sourceCount);
  const targetY = edgePinY(target, edge.targetPinId, lane.targetSlot, lane.targetCount);

  const targetPin = target.pins.find((pin) => pin.id === edge.targetPinId);
  if (targetPin?.side === 'bottom') {
    return bottomEntryPath(sourceX, sourceY, target, targetX, targetY);
  }

  const start = `M ${sourceX} ${sourceY}`;
  const end = `L ${targetX} ${targetY}`;

  if (targetX > sourceX) {
    // The load sits downstream: one vertical channel in the gap between them.
    const centred = (sourceX + targetX) / 2;
    const offset = lane.channelGlobal
      ? zigzagOffset(lane.channelSlot)
      : (lane.channelSlot - (lane.channelCount - 1) / 2) * CHANNEL_SPACING;
    const middleX = clamp(centred + offset, sourceX + 2, targetX - 2);
    return `${start} L ${middleX} ${sourceY} L ${middleX} ${targetY} ${end}`;
  }

  // The load has been dragged upstream of its driver, so the wire leaves the
  // right edge, loops clear of both blocks, and comes back into the left edge.
  const spread = lane.channelSlot * CHANNEL_SPACING;
  const exitX = sourceX + SIDE_STUB + spread;
  const entryX = targetX - SIDE_STUB - spread;
  const below = Math.max(source.y + source.height, target.y + target.height) + DETOUR_GAP + spread;
  const above = Math.min(source.y, target.y) - DETOUR_GAP - spread;
  const middleY = (sourceY + targetY) / 2;
  const detourY = above >= 0 && middleY - above < below - middleY ? above : below;

  return `${start} L ${exitX} ${sourceY} L ${exitX} ${detourY} L ${entryX} ${detourY} L ${entryX} ${targetY} ${end}`;
}

/** Gives every wire its own lane and turns a placement into a drawing. */
export function routeDiagram(
  nodes: readonly DiagramNode[],
  edges: readonly DiagramEdge[],
  width: number | undefined,
  height: number | undefined,
): DiagramLayout {
  const routings = edgeRoutings(edges, nodes);

  return {
    width: Math.max(600, width ?? 600),
    height: Math.max(360, height ?? 360),
    nodes,
    edges: edges.map((edge) => ({
      ...edge,
      path: orthogonalPath(edge, nodes, routings.get(edge.id)),
    })),
  };
}

/**
 * Moves one block and re-routes only the wires touching it.
 *
 * Re-running the whole layout on a drag would move every other block out from
 * under the pointer, which is not what dragging one block should do.
 */
export function moveDiagramNode(
  layout: DiagramLayout,
  nodeId: string,
  requestedX: number,
  requestedY: number,
): DiagramLayout {
  const moved = layout.nodes.find((node) => node.id === nodeId);
  if (!moved) return layout;

  const nodes = layout.nodes.map((node) =>
    node.id === nodeId ? { ...node, x: Math.max(0, requestedX), y: Math.max(0, requestedY) } : node,
  );

  const routings = edgeRoutings(layout.edges, nodes);
  const edges = layout.edges.map((edge) =>
    edge.source === nodeId || edge.target === nodeId
      ? { ...edge, path: orthogonalPath(edge, nodes, routings.get(edge.id)) }
      : edge,
  );

  return { ...layout, nodes, edges };
}

function clamp(value: number, minimum: number, maximum: number): number {
  return Math.max(minimum, Math.min(maximum, value));
}
