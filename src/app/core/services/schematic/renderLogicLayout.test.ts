import { describe, expect, it } from 'vitest';
import type { DiagramLayout, RtlLogic } from '../../domain/models/schematic';
import { renderExpandedLogicLayout, renderLogicLayout } from './renderLogicLayout';

/**
 * Three sibling instance cells side by side, each with no connections
 * between them — the shape that exposed the overlap bug: expanding `b` in
 * place (just growing it, without moving `a`/`c`) draws it straight over
 * its neighbors, since they were positioned for `b`'s original small size.
 */
function threeInstances(): RtlLogic {
  const cell = (id: string) => ({
    id,
    name: id,
    statement: null,
    label: id,
    detail: 'child_mod',
    type: 'child_mod',
    symbol: 'instance' as const,
    pins: [],
    source: null,
  });

  return {
    module: 'top_mod',
    ports: [],
    cells: [cell('a'), cell('b'), cell('c')],
    connections: [],
    warnings: [],
  };
}

/** A big sub-diagram — bigger than any sibling's original gap — to make an
 * un-reflowed overlap unmissable if the fix regresses. */
const HUGE_SUBGRAPH: DiagramLayout = {
  width: 1200,
  height: 800,
  nodes: [],
  edges: [],
};

function overlaps(
  a: { x: number; y: number; width: number; height: number },
  b: { x: number; y: number; width: number; height: number },
): boolean {
  return a.x < b.x + b.width && a.x + a.width > b.x && a.y < b.y + b.height && a.y + a.height > b.y;
}

describe('renderExpandedLogicLayout', () => {
  it('re-lays out every sibling around an expanded block instead of overlapping it', async () => {
    const logic = threeInstances();
    const expansions = new Map([['b', HUGE_SUBGRAPH]]);

    const result = await renderExpandedLogicLayout(logic, expansions);
    const byId = new Map(result.nodes.map((node) => [node.id, node]));
    const [a, b, c] = ['a', 'b', 'c'].map((id) => byId.get(id)!);

    expect(overlaps(a, b)).toBe(false);
    expect(overlaps(b, c)).toBe(false);
    expect(overlaps(a, c)).toBe(false);
    // `b` really did grow to hold its sub-diagram, not just get a token bump.
    expect(b.width).toBeGreaterThan(HUGE_SUBGRAPH.width);
    expect(b.height).toBeGreaterThan(HUGE_SUBGRAPH.height);
  });

  it('is the same as a plain render when nothing is expanded', async () => {
    const logic = threeInstances();
    const plain = await renderLogicLayout(logic);
    const expanded = await renderExpandedLogicLayout(logic, new Map());
    expect(expanded).toEqual(plain);
  });
});
