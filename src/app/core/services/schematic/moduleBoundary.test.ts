import { describe, expect, it } from 'vitest';
import type { DiagramLayout } from '../../domain/models/schematic';
import { computeModuleBoundary } from './moduleBoundary';

function layoutWith(nodes: DiagramLayout['nodes']): DiagramLayout {
  return { width: 1000, height: 500, nodes, edges: [] };
}

describe('computeModuleBoundary', () => {
  it('is null for a layout with no cells at all', () => {
    expect(computeModuleBoundary(layoutWith([]))).toBeNull();
  });

  it('contains every cell, padded out, ignoring where ports actually sit', () => {
    // A port far from the cells (an ELK layering quirk this is deliberately
    // robust against — see the module's own doc comment) must never shrink
    // the box below what the cells themselves need.
    const layout = layoutWith([
      {
        id: 'port:a',
        label: 'a',
        detail: '',
        kind: 'port',
        direction: 'input',
        source: null,
        x: 20,
        y: 40,
        width: 60,
        height: 20,
        pins: [],
      },
      {
        id: 'u1',
        label: 'u1',
        detail: '',
        kind: 'cell',
        symbol: 'gate',
        source: null,
        x: 150,
        y: 30,
        width: 80,
        height: 60,
        pins: [],
      },
      {
        id: 'u2',
        label: 'u2',
        detail: '',
        kind: 'cell',
        symbol: 'gate',
        source: null,
        x: 800,
        y: 30,
        width: 80,
        height: 60,
        pins: [],
      },
      {
        id: 'port:y',
        label: 'y',
        detail: '',
        kind: 'port',
        direction: 'output',
        source: null,
        x: 400,
        y: 40,
        width: 60,
        height: 20,
        pins: [],
      },
    ]);

    const box = computeModuleBoundary(layout);
    expect(box).not.toBeNull();
    // Contains both cells (u1 at 150..230, u2 at 800..880), not clipped by
    // the output port sitting at x=400 (well inside that range).
    expect(box!.x).toBeLessThanOrEqual(150);
    expect(box!.x + box!.width).toBeGreaterThanOrEqual(880);
  });

  it('pads out from the cells own extent on every side', () => {
    const layout = layoutWith([
      {
        id: 'u1',
        label: 'u1',
        detail: '',
        kind: 'cell',
        symbol: 'gate',
        source: null,
        x: 100,
        y: 200,
        width: 80,
        height: 60,
        pins: [],
      },
    ]);

    const box = computeModuleBoundary(layout);
    expect(box!.x).toBeLessThan(100);
    expect(box!.x + box!.width).toBeGreaterThan(180);
    expect(box!.y).toBeLessThan(200);
    expect(box!.y + box!.height).toBeGreaterThan(260);
  });

  it('ignores ports entirely when computing the box', () => {
    const layout = layoutWith([
      {
        id: 'port:a',
        label: 'a',
        detail: '',
        kind: 'port',
        direction: 'input',
        source: null,
        x: -500,
        y: -500,
        width: 60,
        height: 20,
        pins: [],
      },
      {
        id: 'u1',
        label: 'u1',
        detail: '',
        kind: 'cell',
        symbol: 'gate',
        source: null,
        x: 100,
        y: 30,
        width: 80,
        height: 60,
        pins: [],
      },
    ]);

    const box = computeModuleBoundary(layout);
    // The wildly-out-of-line port must not drag the box out to contain it —
    // it stays sized to the one cell (100..180), padded, not the port at -500.
    expect(box!.x).toBe(100 - 32);
    expect(box!.y).toBe(30 - 32);
  });
});
