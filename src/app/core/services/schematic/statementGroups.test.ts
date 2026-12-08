import { describe, expect, it } from 'vitest';
import type { DiagramLayout, DiagramNode } from '../../domain/models/schematic';
import { computeStatementGroups } from './statementGroups';

function cellNode(
  id: string,
  x: number,
  y: number,
  statement?: string,
  symbol: DiagramNode['symbol'] = 'gate',
): DiagramNode {
  return {
    id,
    label: id,
    detail: '',
    kind: 'cell',
    symbol,
    statement,
    source: null,
    x,
    y,
    width: 60,
    height: 40,
    pins: [],
  };
}

function layoutWith(nodes: DiagramNode[]): DiagramLayout {
  return { width: 1000, height: 500, nodes, edges: [] };
}

describe('computeStatementGroups', () => {
  it('groups two adjacent cells sharing one statement', () => {
    const layout = layoutWith([
      cellNode('a', 0, 0, 'assign y = a & b;'),
      cellNode('b', 80, 0, 'assign y = a & b;'),
    ]);

    const groups = computeStatementGroups(layout);
    expect(groups).toHaveLength(1);
    expect(groups[0].label).toBe('assign y = a & b;');
    // Box contains both members.
    expect(groups[0].box.x).toBeLessThanOrEqual(0);
    expect(groups[0].box.x + groups[0].box.width).toBeGreaterThanOrEqual(140);
  });

  it('never groups a single cell alone, even with a statement', () => {
    const layout = layoutWith([cellNode('a', 0, 0, 'assign y = a;')]);
    expect(computeStatementGroups(layout)).toHaveLength(0);
  });

  it('ignores cells with no statement at all', () => {
    const layout = layoutWith([cellNode('a', 0, 0, undefined), cellNode('b', 80, 0, undefined)]);
    expect(computeStatementGroups(layout)).toHaveLength(0);
  });

  it('never groups instance cells — only RTL primitives decompose from one statement', () => {
    const layout = layoutWith([
      cellNode('a', 0, 0, 'u_child inst();', 'instance'),
      cellNode('b', 80, 0, 'u_child inst();', 'instance'),
    ]);
    expect(computeStatementGroups(layout)).toHaveLength(0);
  });

  it('drops a group whose box would sweep in an unrelated cell sitting between its members', () => {
    const layout = layoutWith([
      cellNode('a', 0, 0, 'assign y = a & b;'),
      cellNode('unrelated', 80, 0, 'assign z = c | d;'),
      cellNode('b', 160, 0, 'assign y = a & b;'),
    ]);
    // Without the overlap check this would draw one box around a, b *and*
    // the unrelated cell sitting between them — misleading.
    expect(computeStatementGroups(layout)).toHaveLength(0);
  });

  it('keeps a distant, non-overlapping group and truncates a long statement label', () => {
    const longStatement = 'a'.repeat(60);
    const layout = layoutWith([
      cellNode('a', 0, 0, longStatement),
      cellNode('b', 80, 0, longStatement),
      cellNode('far', 900, 400, 'assign w = e;'),
    ]);
    const groups = computeStatementGroups(layout);
    expect(groups).toHaveLength(1);
    expect(groups[0].label.endsWith('…')).toBe(true);
    expect(groups[0].label.length).toBeLessThan(longStatement.length);
  });
});
