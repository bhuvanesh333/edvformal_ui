import type { DiagramLayout, DiagramNode, DiagramPin } from '../../domain/models/schematic';
import { edgeRoutings, orthogonalPath } from './edgeRouting';
import { nodeBodyBox } from './schematicText';

/**
 * Inline "gate view" expansion — replacing one block with a bounded card
 * holding its own gate-level sub-diagram, in place, inside the same
 * top-level canvas. Ported from Edva_ui's `expandGateGroups`/`gateFrame`/
 * `gateBoundaryPath` (`rtl-schematic.component.ts`), simplified: this
 * doesn't reposition sibling blocks to avoid overlap the way Edva_ui's does
 * — that's layout polish on top of the feature, not what makes clicking a
 * block actually show its own gates.
 */

/** Band an expanded block keeps above its gates for the title. Collapsing
 * happens by clicking the card's own border/frame, not a dedicated button —
 * there's nothing else the header needs to leave room for. */
export const GATE_HEADER = 44;
/** Clear space between the block border and the panel the gates sit on. */
export const GATE_INSET = 16;
export const GATE_MIN_BODY_WIDTH = 360;

export interface GateFrame {
  readonly originX: number;
  readonly originY: number;
  readonly panelX: number;
  readonly panelY: number;
  readonly panelWidth: number;
  readonly panelHeight: number;
}

/** The card an expanded block is drawn as: a header holding the title, then
 * the panel its gates sit on. */
export function gateFrame(node: DiagramNode): GateFrame {
  const body = nodeBodyBox(node.width, node.pins);
  return {
    originX: body.x + GATE_INSET,
    originY: GATE_HEADER,
    panelX: body.x + 8,
    panelY: GATE_HEADER - 8,
    panelWidth: Math.max(0, body.width - 16),
    panelHeight: Math.max(0, node.height - GATE_HEADER),
  };
}

/** The pin on the sub-graph a block's own pin corresponds to — its `label`
 * is the raw Yosys pin name (`A`, `CLK`, ...), matching the `net_<id>`-style
 * suffix on the block's own pin id (`logic-pin:<cellId>:<pinName>`). */
function subgraphPortFor(pin: DiagramPin, graph: DiagramLayout | undefined): DiagramNode | undefined {
  const pinName = pin.id.slice(pin.id.lastIndexOf(':') + 1);
  return graph?.nodes.find((candidate) => candidate.kind === 'port' && candidate.label === pinName);
}

/** Wires from a block's own pin stubs straight across to where its
 * sub-diagram's matching port actually sits, so the boundary reads as one
 * continuous wire rather than two disconnected stubs. */
export function gateBoundaryPath(node: DiagramNode, graph: DiagramLayout): string {
  const body = nodeBodyBox(node.width, node.pins);
  const segments: string[] = [];
  for (const pin of node.pins) {
    const port = subgraphPortFor(pin, graph);
    if (!port) continue;
    const end = body.x + GATE_INSET + port.x + (pin.side === 'right' ? port.width : 0);
    segments.push(`M ${pin.x} ${pin.y} H ${end}`);
  }
  return segments.join(' ');
}

/**
 * Replaces one node with an enlarged card sized to fit `graph` (its own
 * gate-level sub-diagram), realigns that node's own pins to the sub-graph's
 * port positions so the boundary wires line up, and re-routes only the
 * edges that actually touch it.
 */
export function expandNodeForGateView(
  base: DiagramLayout,
  nodeId: string,
  graph: DiagramLayout | undefined,
): DiagramLayout {
  const target = base.nodes.find((node) => node.id === nodeId);
  if (!target) return base;

  const body = nodeBodyBox(target.width, target.pins);
  const rightBand = target.width - body.x - body.width;
  const bodyWidth = Math.max((graph?.width ?? 400) + GATE_INSET * 2, GATE_MIN_BODY_WIDTH);
  const width = Math.max(target.width, body.x + rightBand + bodyWidth);
  const height = Math.max(target.height, (graph?.height ?? 100) + GATE_HEADER + GATE_INSET);

  const pins = target.pins.map((pin) => {
    const port = subgraphPortFor(pin, graph);
    return {
      ...pin,
      x: pin.side === 'left' ? body.x : width - rightBand,
      y: port ? GATE_HEADER + port.y + port.height / 2 : pin.y,
    };
  });

  const enlarged: DiagramNode = { ...target, width, height, pins };
  const nodes = base.nodes.map((node) => (node.id === nodeId ? enlarged : node));
  const routings = edgeRoutings(base.edges, nodes);
  const edges = base.edges.map((edge) =>
    edge.source === nodeId || edge.target === nodeId
      ? { ...edge, path: orthogonalPath(edge, nodes, routings.get(edge.id)) }
      : edge,
  );

  return {
    ...base,
    nodes,
    edges,
    width: Math.max(base.width, enlarged.x + width + 32),
    height: Math.max(base.height, enlarged.y + height + 32),
  };
}
