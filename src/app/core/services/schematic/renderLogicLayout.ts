import ELK, { type ElkNode } from 'elkjs/lib/elk.bundled';
import type { DiagramLayout, RtlLogic } from '../../domain/models/schematic';
import { expandNodeForGateView } from './gateExpansion';
import { buildLogicLayout, LOGIC_LAYOUT_OPTIONS, logicGraphEdges, logicGraphNodes } from './logicDiagram';

const elk = new ELK();

/** A node's target size, to declare to the layout engine instead of its own
 * natural (un-expanded) one — what makes an enlarged, expanded block push
 * its siblings out of the way instead of drawing on top of them. */
export interface NodeSizeOverride {
  readonly width: number;
  readonly height: number;
}

/**
 * Lays out one module's elaborated logic cells and returns the finished,
 * routed diagram.
 *
 * `logicGraphNodes`/`logicGraphEdges` (already ported from Edva_ui) describe
 * *what* to lay out; this is the one piece Edva_ui didn't need a browser
 * equivalent of — actually calling an ELK instance and feeding its placement
 * back into `buildLogicLayout`. Mirrors `renderNetlist.ts`'s own use of
 * `elkjs/lib/elk.bundled` (the browser-safe build) for the same reason: the
 * package's default export requires Node's `elkjs` (via `web-worker`), which
 * doesn't bundle for a browser.
 *
 * `sizeOverrides` declares a node's size to ELK as something other than its
 * own natural one — used by `renderExpandedLogicLayout` to make an expanded
 * block's real (larger) footprint part of what ELK lays everything else
 * around, rather than a node this layout run never learns about growing.
 */
export function renderLogicLayout(
  logic: RtlLogic,
  sizeOverrides?: ReadonlyMap<string, NodeSizeOverride>,
): Promise<DiagramLayout> {
  const children = logicGraphNodes(logic).map((node) => {
    const override = sizeOverrides?.get(node.id);
    return override ? { ...node, width: override.width, height: override.height } : node;
  });
  const graph: ElkNode = {
    id: 'root',
    layoutOptions: LOGIC_LAYOUT_OPTIONS,
    children,
    edges: logicGraphEdges(logic),
  };

  return elk.layout(graph).then((placement) => buildLogicLayout(logic, placement));
}

/**
 * The whole-module diagram with a set of top-level blocks shown expanded in
 * place — each holding its own gate-level sub-diagram (`expansions`, keyed
 * by node id) — and every *other* node laid out around their real,
 * already-enlarged footprint instead of overlapping them.
 *
 * A plain client-side resize (just growing the one node in place, as
 * `expandNodeForGateView` does on its own) can't move its neighbors out of
 * the way — they were positioned for the node's original, small size. So
 * this re-runs the whole-module ELK layout with that node's target size
 * (computed the same way `expandNodeForGateView` sizes it) declared up
 * front, which pushes every sibling out of the way the same way a normal
 * layout pass would for a node that was simply always that big. Once ELK has
 * settled everyone else around it, `expandNodeForGateView` is applied once
 * more on top — a no-op on the now-already-correct size, but still what
 * realigns the block's own pins to its sub-diagram's ports and re-routes its
 * boundary edges, exactly as it does for a single expanded node today.
 */
export async function renderExpandedLogicLayout(
  logic: RtlLogic,
  expansions: ReadonlyMap<string, DiagramLayout>,
): Promise<DiagramLayout> {
  if (expansions.size === 0) return renderLogicLayout(logic);

  const natural = await renderLogicLayout(logic);
  const sizeOverrides = new Map<string, NodeSizeOverride>();
  for (const [nodeId, subgraph] of expansions) {
    const target = expandNodeForGateView(natural, nodeId, subgraph).nodes.find((node) => node.id === nodeId);
    if (target) sizeOverrides.set(nodeId, { width: target.width, height: target.height });
  }

  const reflowed = await renderLogicLayout(logic, sizeOverrides);
  let result = reflowed;
  for (const [nodeId, subgraph] of expansions) {
    result = expandNodeForGateView(result, nodeId, subgraph);
  }
  return result;
}
