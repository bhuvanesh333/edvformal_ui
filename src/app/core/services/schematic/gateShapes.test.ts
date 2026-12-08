import { describe, expect, it } from 'vitest';
import { gateShape, gateShapeKind } from './gateShapes';

describe('gateShapeKind', () => {
  it('classifies the basic boolean gates', () => {
    expect(gateShapeKind('$and')).toBe('and');
    expect(gateShapeKind('$or')).toBe('or');
    expect(gateShapeKind('$xor')).toBe('xor');
    expect(gateShapeKind('$not')).toBe('not');
  });

  it('classifies the negated family ahead of their plain counterpart', () => {
    expect(gateShapeKind('$_NAND_')).toBe('nand');
    expect(gateShapeKind('$_NOR_')).toBe('nor');
    expect(gateShapeKind('$_XNOR_')).toBe('xnor');
  });

  it('reads $logic_*/$reduce_* variants as their plain gate', () => {
    expect(gateShapeKind('$logic_and')).toBe('and');
    expect(gateShapeKind('$logic_or')).toBe('or');
    expect(gateShapeKind('$reduce_and')).toBe('and');
    expect(gateShapeKind('$reduce_xor')).toBe('xor');
    expect(gateShapeKind('$reduce_xnor')).toBe('xnor');
  });

  it('reads $reduce_bool as an OR (is any bit true)', () => {
    expect(gateShapeKind('$reduce_bool')).toBe('or');
  });

  it('returns null for a non-gate cell type', () => {
    expect(gateShapeKind('$add')).toBeNull();
    expect(gateShapeKind('$mux')).toBeNull();
    expect(gateShapeKind('$dff')).toBeNull();
    expect(gateShapeKind(undefined)).toBeNull();
  });
});

describe('gateShape', () => {
  it('draws every kind as a non-empty filled path', () => {
    const kinds = ['and', 'or', 'xor', 'not', 'nand', 'nor', 'xnor'] as const;
    for (const kind of kinds) {
      const shape = gateShape(kind, 10, 60, 40);
      expect(shape.path.length).toBeGreaterThan(0);
    }
  });

  it('gives the NOT family a bubble but not AND/OR', () => {
    expect(gateShape('not', 0, 60, 40).bubble).toBeDefined();
    expect(gateShape('nand', 0, 60, 40).bubble).toBeDefined();
    expect(gateShape('nor', 0, 60, 40).bubble).toBeDefined();
    expect(gateShape('xnor', 0, 60, 40).bubble).toBeDefined();
    expect(gateShape('and', 0, 60, 40).bubble).toBeUndefined();
    expect(gateShape('or', 0, 60, 40).bubble).toBeUndefined();
  });

  it('gives only the XOR family an extra back-curve stroke', () => {
    expect(gateShape('xor', 0, 60, 40).extraStroke).toBeDefined();
    expect(gateShape('xnor', 0, 60, 40).extraStroke).toBeDefined();
    expect(gateShape('or', 0, 60, 40).extraStroke).toBeUndefined();
    expect(gateShape('and', 0, 60, 40).extraStroke).toBeUndefined();
  });

  it("positions the negated family's bubble just past the body box", () => {
    const bodyX = 20;
    const width = 60;
    expect(gateShape('nand', bodyX, width, 40).bubble!.cx).toBeGreaterThan(bodyX + width);
    expect(gateShape('nor', bodyX, width, 40).bubble!.cx).toBeGreaterThan(bodyX + width);
    expect(gateShape('xnor', bodyX, width, 40).bubble!.cx).toBeGreaterThan(bodyX + width);
  });
});
