import type { DiagramLayout, DiagramNode } from '../../domain/models/schematic';
import type { Box } from './moduleBoundary';

/** Clearance kept between a group's own members and its drawn boundary. */
const GROUP_PAD = 14;
/** How much of a statement prints on the group's own label before it's cut
 * short — long enough to identify the line, short enough not to overrun a
 * small group's own box. */
const STATEMENT_LABEL_MAX = 40;

export interface StatementGroup {
  readonly label: string;
  readonly box: Box;
}

function nodeBox(node: DiagramNode): Box {
  return { x: node.x, y: node.y, width: node.width, height: node.height };
}

function boxesOverlap(a: Box, b: Box): boolean {
  return a.x < b.x + b.width && a.x + a.width > b.x && a.y < b.y + b.height && a.y + a.height > b.y;
}

function boundingBoxOf(nodes: readonly DiagramNode[]): Box {
  const left = Math.min(...nodes.map((node) => node.x));
  const top = Math.min(...nodes.map((node) => node.y));
  const right = Math.max(...nodes.map((node) => node.x + node.width));
  const bottom = Math.max(...nodes.map((node) => node.y + node.height));
  return {
    x: left - GROUP_PAD,
    y: top - GROUP_PAD,
    width: right - left + GROUP_PAD * 2,
    height: bottom - top + GROUP_PAD * 2,
  };
}

/**
 * Cells that came from the exact same HDL statement, boxed and labelled
 * together — Yosys often decomposes one wide expression (a multi-bit mux, a
 * comparison) into several primitive cells, and grouping them back under a
 * dashed boundary reads as "this is one piece of RTL", the way a real
 * schematic viewer's own hierarchical grouping does.
 *
 * Deliberately *not* fed back into ELK's own layout — this only groups
 * cells that already ended up placed close enough together that a
 * bounding box around them doesn't also sweep in some unrelated cell. A
 * group whose box would enclose a non-member is dropped rather than drawn
 * misleadingly. A real hierarchical/clustered layout (feeding the grouping
 * into ELK itself as nested compound nodes, so members are kept adjacent
 * by construction) would never need that check, but is a much larger
 * structural change than annotating an already-computed placement after
 * the fact.
 */
export function computeStatementGroups(layout: DiagramLayout): readonly StatementGroup[] {
  const groupable = layout.nodes.filter(
    (node): node is DiagramNode & { statement: string } =>
      node.kind === 'cell' && node.symbol !== 'instance' && Boolean(node.statement),
  );

  const byStatement = new Map<string, DiagramNode[]>();
  for (const node of groupable) {
    const bucket = byStatement.get(node.statement);
    if (bucket) bucket.push(node);
    else byStatement.set(node.statement, [node]);
  }

  const groups: StatementGroup[] = [];
  for (const [statement, members] of byStatement) {
    if (members.length < 2) continue;
    const box = boundingBoxOf(members);
    const overlapsOutsider = layout.nodes.some(
      (node) => !members.includes(node) && boxesOverlap(box, nodeBox(node)),
    );
    if (overlapsOutsider) continue;
    groups.push({
      label:
        statement.length > STATEMENT_LABEL_MAX
          ? `${statement.slice(0, STATEMENT_LABEL_MAX - 1)}…`
          : statement,
      box,
    });
  }
  return groups;
}
