import { describe, expect, it } from 'vitest';
import type { DiagramLayout } from '../../domain/models/schematic';
import { expandNodeForGateView, gateFrame } from './gateExpansion';

const baseLayout: DiagramLayout = {
  width: 400,
  height: 200,
  nodes: [
    {
      id: 'port:a',
      label: 'a',
      detail: 'input',
      kind: 'port',
      source: null,
      x: 0,
      y: 40,
      width: 40,
      height: 20,
      pins: [],
    },
    {
      id: 'u_child',
      label: 'u_child',
      detail: 'child_mod',
      kind: 'cell',
      symbol: 'instance',
      source: null,
      x: 100,
      y: 20,
      width: 120,
      height: 60,
      pins: [
        {
          id: 'logic-pin:u_child:A',
          name: 'A',
          net: 'a',
          direction: 'input',
          bits: 1,
          side: 'left',
          x: 0,
          y: 20,
        },
        {
          id: 'logic-pin:u_child:Y',
          name: 'Y',
          net: 'y',
          direction: 'output',
          bits: 1,
          side: 'right',
          x: 120,
          y: 20,
        },
      ],
    },
    {
      id: 'port:y',
      label: 'y',
      detail: 'output',
      kind: 'port',
      source: null,
      x: 300,
      y: 40,
      width: 40,
      height: 20,
      pins: [],
    },
  ],
  edges: [
    {
      id: 'e1',
      net: 'a',
      source: 'port:a',
      target: 'u_child',
      sourcePinId: undefined,
      targetPinId: 'logic-pin:u_child:A',
      path: 'M 40 50 L 100 40',
    },
    {
      id: 'e2',
      net: 'y',
      source: 'u_child',
      target: 'port:y',
      sourcePinId: 'logic-pin:u_child:Y',
      targetPinId: undefined,
      path: 'M 220 40 L 300 50',
    },
  ],
};

const subGraph: DiagramLayout = {
  width: 200,
  height: 80,
  nodes: [
    {
      id: 'sub-port:A',
      label: 'A',
      detail: '',
      kind: 'port',
      source: null,
      x: 0,
      y: 10,
      width: 30,
      height: 20,
      pins: [],
    },
    {
      id: 'sub-port:Y',
      label: 'Y',
      detail: '',
      kind: 'port',
      source: null,
      x: 170,
      y: 40,
      width: 30,
      height: 20,
      pins: [],
    },
  ],
  edges: [],
};

describe('expandNodeForGateView', () => {
  it('enlarges the target node to fit the sub-graph', () => {
    const result = expandNodeForGateView(baseLayout, 'u_child', subGraph);
    const node = result.nodes.find((n) => n.id === 'u_child')!;
    expect(node.width).toBeGreaterThan(120);
    expect(node.height).toBeGreaterThan(60);
  });

  it("realigns the node's pins to the sub-graph's matching port y position", () => {
    const result = expandNodeForGateView(baseLayout, 'u_child', subGraph);
    const node = result.nodes.find((n) => n.id === 'u_child')!;
    const pinA = node.pins.find((p) => p.name === 'A')!;
    const pinY = node.pins.find((p) => p.name === 'Y')!;
    // GATE_HEADER (44) + subgraph port's own y (10) + half its height (10) = 64
    expect(pinA.y).toBe(64);
    // 44 + 40 + 10 = 94
    expect(pinY.y).toBe(94);
  });

  it('re-routes only the edges touching the expanded node', () => {
    const result = expandNodeForGateView(baseLayout, 'u_child', subGraph);
    const e1 = result.edges.find((e) => e.id === 'e1')!;
    const e2 = result.edges.find((e) => e.id === 'e2')!;
    expect(e1.path).not.toBe('M 40 50 L 100 40');
    expect(e2.path).not.toBe('M 220 40 L 300 50');
  });

  it('leaves unrelated nodes and layout untouched otherwise', () => {
    const result = expandNodeForGateView(baseLayout, 'u_child', subGraph);
    const portA = result.nodes.find((n) => n.id === 'port:a')!;
    expect(portA).toEqual(baseLayout.nodes[0]);
  });

  it('grows the overall canvas size to fit the enlarged node', () => {
    const result = expandNodeForGateView(baseLayout, 'u_child', subGraph);
    expect(result.width).toBeGreaterThanOrEqual(baseLayout.width);
    expect(result.height).toBeGreaterThanOrEqual(baseLayout.height);
  });

  it('is a no-op for an unknown node id', () => {
    expect(expandNodeForGateView(baseLayout, 'nope', subGraph)).toBe(baseLayout);
  });
});

describe('gateFrame', () => {
  it('reserves a header band above the panel', () => {
    const node = baseLayout.nodes[1];
    const frame = gateFrame(node);
    expect(frame.originY).toBe(44);
    expect(frame.panelY).toBe(36);
  });
});
