import { describe, expect, it } from 'vitest';
import type { DiagramEdge, DiagramNode, RtlModule } from '../../domain/models/schematic';
import { instanceNodeId, instancePinId, portNodeId } from '../../domain/models/schematic';
import {
  connectivityEdges,
  connectivityGraphNodes,
  endpointsForNet,
  instancePinTransitions,
  moduleSourceFiles,
} from './connectivityDiagram';
import { edgeRoutings, moveDiagramNode, orthogonalPath, routeDiagram } from './edgeRouting';
import { buildSymbol } from './symbolLayout';
import {
  edgesTouchingNode,
  fanoutSourcePinIds,
  intersectBits,
  intersects,
  traceEdges,
  traceEdgesForNet,
  traceEdgesFromPin,
  traceEdgesFromPinBothDirections,
} from './tracing';

/**
 * A two-stage pipeline: `in → u_comb → u_reg → out`.
 *
 * `u_comb` is combinational and `u_reg` is a register, which is what makes the
 * sequential-boundary rule observable.
 */
const PIPELINE: RtlModule = {
  name: 'pipe',
  source: { path: 'rtl/pipe.v', line: 1 },
  ports: [
    { name: 'din', direction: 'input', bits: ['din#0'] },
    { name: 'clk', direction: 'input', bits: ['clk#0'] },
    { name: 'dout', direction: 'output', bits: ['dout#0'] },
  ],
  instances: [
    {
      id: 'u_comb',
      name: 'u_comb',
      moduleType: 'comb',
      source: null,
      connections: [
        { port: 'a', name: 'din', direction: 'input', bits: ['din#0'] },
        { port: 'y', name: 'mid', direction: 'output', bits: ['mid#0'] },
      ],
    },
    {
      id: 'u_reg',
      name: 'u_reg',
      moduleType: 'reg1',
      source: null,
      connections: [
        { port: 'd', name: 'mid', direction: 'input', bits: ['mid#0'] },
        { port: 'clk', name: 'clk', direction: 'input', bits: ['clk#0'] },
        { port: 'q', name: 'dout', direction: 'output', bits: ['dout#0'] },
      ],
    },
  ],
  nets: [
    { name: 'din', bits: ['din#0'] },
    { name: 'clk', bits: ['clk#0'] },
    { name: 'mid', bits: ['mid#0'] },
    { name: 'dout', bits: ['dout#0'] },
  ],
};

const COMB: RtlModule = {
  name: 'comb',
  source: { path: 'rtl/comb.v', line: 1 },
  ports: [
    { name: 'a', direction: 'input', bits: ['a#0'] },
    { name: 'y', direction: 'output', bits: ['y#0'] },
  ],
  instances: [],
  nets: [],
  dependencies: [{ output: 'y', kind: 'combinational', inputs: ['a'], source: null }],
};

const REG1: RtlModule = {
  name: 'reg1',
  source: { path: 'rtl/reg1.v', line: 1 },
  ports: [
    { name: 'd', direction: 'input', bits: ['d#0'] },
    { name: 'clk', direction: 'input', bits: ['clk#0'] },
    { name: 'q', direction: 'output', bits: ['q#0'] },
  ],
  instances: [],
  nets: [],
  dependencies: [{ output: 'q', kind: 'register', inputs: ['d', 'clk'], source: null }],
};

const MODULES = [PIPELINE, COMB, REG1];

describe('connectivityGraphNodes', () => {
  const nodes = connectivityGraphNodes(PIPELINE);

  it('emits one node per port and per instance', () => {
    expect(nodes).toHaveLength(5);
  });

  it('gives every node a positive size for the layout engine', () => {
    expect(nodes.every((node) => node.width > 0 && node.height > 0)).toBe(true);
  });

  it('pins inputs to the first layer and outputs to the last', () => {
    const din = nodes.find((node) => node.id === portNodeId('din'))!;
    const dout = nodes.find((node) => node.id === portNodeId('dout'))!;

    expect(din.layoutOptions?.['org.eclipse.elk.layered.layering.layerConstraint']).toBe('FIRST');
    expect(dout.layoutOptions?.['org.eclipse.elk.layered.layering.layerConstraint']).toBe('LAST');
  });
});

describe('endpointsForNet', () => {
  it('treats a module input as a driver of the internal net', () => {
    // Looking outward from inside the module, an input feeds the logic.
    const endpoints = endpointsForNet(PIPELINE, ['din#0']);
    const port = endpoints.find((endpoint) => endpoint.nodeId === portNodeId('din'))!;

    expect(port.direction).toBe('driver');
  });

  it('treats a module output as a load', () => {
    const endpoints = endpointsForNet(PIPELINE, ['dout#0']);
    const port = endpoints.find((endpoint) => endpoint.nodeId === portNodeId('dout'))!;

    expect(port.direction).toBe('load');
  });

  it('treats an inout as both', () => {
    const withInout: RtlModule = {
      ...PIPELINE,
      ports: [...PIPELINE.ports, { name: 'io', direction: 'inout', bits: ['io#0'] }],
    };
    const endpoints = endpointsForNet(withInout, ['io#0']);

    expect(endpoints.find((e) => e.nodeId === portNodeId('io'))?.direction).toBe('both');
  });

  it('ignores endpoints that share no bits with the net', () => {
    expect(endpointsForNet(PIPELINE, ['unrelated#0'])).toEqual([]);
  });

  it('deduplicates identical endpoints', () => {
    const endpoints = endpointsForNet(PIPELINE, ['mid#0']);
    const keys = endpoints.map((e) => `${e.nodeId}:${e.pinId}:${e.direction}`);

    expect(new Set(keys).size).toBe(keys.length);
  });
});

describe('connectivityEdges', () => {
  const edges = connectivityEdges(PIPELINE);

  it('creates one wire per driver/load pair', () => {
    // mid: u_comb.y drives u_reg.d
    const mid = edges.filter((edge) => edge.net === 'mid');
    expect(mid).toHaveLength(1);
    expect(mid[0].source).toBe(instanceNodeId('u_comb'));
    expect(mid[0].target).toBe(instanceNodeId('u_reg'));
  });

  it('records the pins each wire attaches to', () => {
    const mid = edges.find((edge) => edge.net === 'mid')!;
    expect(mid.sourcePinId).toBe(instancePinId('u_comb', 'y'));
    expect(mid.targetPinId).toBe(instancePinId('u_reg', 'd'));
  });

  it('never wires a block to itself', () => {
    expect(edges.every((edge) => edge.source !== edge.target)).toBe(true);
  });

  it('narrows each wire to the bits actually shared', () => {
    expect(edges.find((edge) => edge.net === 'mid')?.bits).toEqual(['mid#0']);
  });
});

describe('instancePinTransitions', () => {
  it('marks a register instance as sequential', () => {
    const transitions = instancePinTransitions(PIPELINE, MODULES);
    const regArc = transitions.find(
      (t) => t.nodeId === instanceNodeId('u_reg') && t.outputPinId === instancePinId('u_reg', 'q'),
    );

    expect(regArc?.sequential).toBe(true);
  });

  it('marks a combinational instance as not sequential', () => {
    const transitions = instancePinTransitions(PIPELINE, MODULES);
    const combArc = transitions.find((t) => t.nodeId === instanceNodeId('u_comb'));

    expect(combArc?.sequential).toBe(false);
  });

  it('emits nothing for a module with no dependency information', () => {
    // A leaf with no dependencies stays an opaque black box on purpose.
    const transitions = instancePinTransitions(PIPELINE, [PIPELINE]);
    expect(transitions).toEqual([]);
  });

  it('only connects inputs the dependency actually lists', () => {
    const transitions = instancePinTransitions(PIPELINE, MODULES);
    const combInputs = transitions
      .filter((t) => t.nodeId === instanceNodeId('u_comb'))
      .map((t) => t.inputPinId);

    expect(combInputs).toEqual([instancePinId('u_comb', 'a')]);
  });
});

describe('tracing', () => {
  const edges: DiagramEdge[] = connectivityEdges(PIPELINE).map((edge) => ({
    ...edge,
    path: '',
  }));
  const transitions = instancePinTransitions(PIPELINE, MODULES);
  const doutEdge = edges.find((edge) => edge.net === 'dout')!;

  it('walks upstream through a register when allowed', () => {
    const traced = traceEdges(edges, doutEdge, 'upstream', transitions, true);
    // dout <- u_reg <- mid <- u_comb <- din
    expect(traced.size).toBeGreaterThanOrEqual(3);
  });

  it('stops at the register when sequential crossing is disallowed', () => {
    const through = traceEdges(edges, doutEdge, 'upstream', transitions, true);
    const stopped = traceEdges(edges, doutEdge, 'upstream', transitions, false);

    expect(stopped.size).toBeLessThan(through.size);
  });

  it('always includes the wire the trace started from', () => {
    expect(traceEdges(edges, doutEdge, 'upstream', transitions, false).has(doutEdge.id)).toBe(true);
  });

  it('walks downstream from a driver', () => {
    const dinEdge = edges.find((edge) => edge.net === 'din')!;
    const traced = traceEdges(edges, dinEdge, 'downstream', transitions, true);

    expect(traced.has(edges.find((edge) => edge.net === 'mid')!.id)).toBe(true);
  });

  it('passes through a block with no transition metadata', () => {
    // No metadata means unresolved behaviour, so the trace must not stop.
    const traced = traceEdges(edges, doutEdge, 'upstream', [], true);
    expect(traced.size).toBeGreaterThan(1);
  });

  it('seeds every branch of a named net', () => {
    const fanout: DiagramEdge[] = [
      { id: 'e1', net: 'n', source: 'a', target: 'b', path: '' },
      { id: 'e2', net: 'n', source: 'a', target: 'c', path: '' },
    ];
    const traced = traceEdgesForNet(fanout, fanout[0], 'downstream', [], true);

    expect(traced.has('e1')).toBe(true);
    expect(traced.has('e2')).toBe(true);
  });

  it('traces an unnamed wire alone', () => {
    // Two unnamed wires are not necessarily the same net.
    const unnamed: DiagramEdge[] = [
      { id: 'e1', net: null, source: 'a', target: 'b', path: '' },
      { id: 'e2', net: null, source: 'a', target: 'c', path: '' },
    ];
    const traced = traceEdgesForNet(unnamed, unnamed[0], 'downstream', [], true);

    expect(traced.has('e2')).toBe(false);
  });

  it('traces from a pin in both directions', () => {
    const pinId = instancePinId('u_reg', 'd');
    const both = traceEdgesFromPinBothDirections(edges, pinId, transitions, true);
    const up = traceEdgesFromPin(edges, pinId, 'upstream', transitions, true);

    expect(both.size).toBeGreaterThanOrEqual(up.size);
  });

  it('returns nothing for a pin no wire touches', () => {
    expect(traceEdgesFromPin(edges, 'nonexistent-pin', 'upstream', transitions, true).size).toBe(0);
  });

  it('terminates on a cycle', () => {
    const cyclic: DiagramEdge[] = [
      { id: 'e1', net: 'loop', source: 'a', target: 'b', path: '' },
      { id: 'e2', net: 'loop', source: 'b', target: 'a', path: '' },
    ];
    expect(() => traceEdges(cyclic, cyclic[0], 'downstream', [], true)).not.toThrow();
  });

  it('collects every wire touching a block, with no walking through it', () => {
    const touching = edgesTouchingNode(edges, instanceNodeId('u_comb'));

    expect(touching.has(edges.find((edge) => edge.net === 'din')!.id)).toBe(true);
    expect(touching.has(edges.find((edge) => edge.net === 'mid')!.id)).toBe(true);
    // dout is on the far side of u_reg, not directly wired to u_comb.
    expect(touching.has(edges.find((edge) => edge.net === 'dout')!.id)).toBe(false);
  });

  it('returns nothing for a block no wire touches', () => {
    expect(edgesTouchingNode(edges, 'nonexistent-node').size).toBe(0);
  });
});

describe('fanoutSourcePinIds', () => {
  it('flags a pin driving more than one wire', () => {
    const fanned: DiagramEdge[] = [
      {
        id: 'e1',
        net: 'n',
        source: 'a',
        target: 'b',
        sourcePinId: 'a.out',
        path: '',
      },
      {
        id: 'e2',
        net: 'n',
        source: 'a',
        target: 'c',
        sourcePinId: 'a.out',
        path: '',
      },
    ];
    const fanout = fanoutSourcePinIds(fanned);
    expect(fanout.has('a.out')).toBe(true);
  });

  it('leaves a pin with a single load unflagged', () => {
    const single: DiagramEdge[] = [
      {
        id: 'e1',
        net: 'n',
        source: 'a',
        target: 'b',
        sourcePinId: 'a.out',
        path: '',
      },
    ];
    expect(fanoutSourcePinIds(single).size).toBe(0);
  });

  it('ignores edges with no recorded source pin (a port with no pin geometry)', () => {
    const noPin: DiagramEdge[] = [
      { id: 'e1', net: 'n', source: 'port:a', target: 'b', path: '' },
      { id: 'e2', net: 'n', source: 'port:a', target: 'c', path: '' },
    ];
    expect(fanoutSourcePinIds(noPin).size).toBe(0);
  });
});

describe('bit helpers', () => {
  it('detects shared bits', () => {
    expect(intersects(['a', 'b'], ['b', 'c'])).toBe(true);
    expect(intersects(['a'], ['b'])).toBe(false);
  });

  it('intersects several bit groups', () => {
    expect(intersectBits(['a', 'b', 'c'], ['b', 'c'], ['c'])).toEqual(['c']);
  });

  it('returns nothing for no groups', () => {
    expect(intersectBits()).toEqual([]);
  });
});

describe('edge routing', () => {
  const node = (id: string, x: number, y: number): DiagramNode => ({
    id,
    label: id,
    detail: '',
    kind: 'instance',
    source: null,
    x,
    y,
    width: 100,
    height: 60,
    pins: [],
  });

  const nodes = [node('a', 0, 0), node('b', 300, 0)];

  it('gives wires between the same blocks distinct channels', () => {
    const edges: DiagramEdge[] = [
      { id: 'e1', net: 'n1', source: 'a', target: 'b', path: '' },
      { id: 'e2', net: 'n2', source: 'a', target: 'b', path: '' },
    ];
    const routings = edgeRoutings(edges);

    expect(routings.get('e1')?.channelSlot).toBe(0);
    expect(routings.get('e2')?.channelSlot).toBe(1);
    expect(routings.get('e2')?.channelCount).toBe(2);

    // Distinct channels must produce distinct paths, or they draw as one wire.
    const first = orthogonalPath(edges[0], nodes, routings.get('e1'));
    const second = orthogonalPath(edges[1], nodes, routings.get('e2'));
    expect(first).not.toBe(second);
  });

  it('gives two entirely unrelated wires distinct channels when their spans overlap', () => {
    // Four blocks, two edges that share no endpoint at all (p->q, r->s) but
    // whose horizontal spans overlap — without `nodes`, `edgeRoutings` has
    // no way to know that and would put both in the same (single-member)
    // "pair" channel, landing them on the same middle-jog X.
    const overlapping = [node('p', 0, 0), node('q', 400, 0), node('r', 50, 200), node('s', 350, 200)];
    const edges: DiagramEdge[] = [
      { id: 'pq', net: 'n1', source: 'p', target: 'q', path: '' },
      { id: 'rs', net: 'n2', source: 'r', target: 's', path: '' },
    ];

    const routings = edgeRoutings(edges, overlapping);
    expect(routings.get('pq')?.channelSlot).not.toBe(routings.get('rs')?.channelSlot);

    const first = orthogonalPath(edges[0], overlapping, routings.get('pq'));
    const second = orthogonalPath(edges[1], overlapping, routings.get('rs'));
    // Distinct middle-jog X on each, not the same centred value both would
    // independently compute with no coordination between them.
    const middleXOf = (path: string) => path.split(' ')[2];
    expect(middleXOf(first)).not.toBe(middleXOf(second));
  });

  it("doesn't collapse two narrow-span wires onto the same clamp boundary just because an unrelated cluster elsewhere needed many lanes", () => {
    // Reproduces a real bug: `clk` and `en` both feed the same nearby
    // instance across a short span (~108px), but many OTHER wires far away
    // in the diagram overlap each other widely and need several lanes.
    // Centring each edge's offset on the diagram-wide lane *count* (instead
    // of its own lane *number*) pushed clk/en's offsets past their own
    // narrow span's clamp bound — both landed on the exact same clamped
    // middle-jog X, drawing as one line where the design has two.
    const farNodes = [
      node('wide-a', 0, 400),
      node('wide-b', 500, 400),
      node('wide-c', 20, 460),
      node('wide-d', 520, 460),
      node('wide-e', 40, 520),
      node('wide-f', 540, 520),
      node('wide-g', 60, 580),
      node('wide-h', 560, 580),
      node('clk-port', 0, 0),
      node('en-port', 0, 80),
      node('d1', 288, 0),
    ];
    const edges: DiagramEdge[] = [
      { id: 'wide1', net: 'w1', source: 'wide-a', target: 'wide-b', path: '' },
      { id: 'wide2', net: 'w2', source: 'wide-c', target: 'wide-d', path: '' },
      { id: 'wide3', net: 'w3', source: 'wide-e', target: 'wide-f', path: '' },
      { id: 'wide4', net: 'w4', source: 'wide-g', target: 'wide-h', path: '' },
      { id: 'clk', net: 'clk', source: 'clk-port', target: 'd1', path: '' },
      { id: 'en', net: 'en', source: 'en-port', target: 'd1', path: '' },
    ];

    const routings = edgeRoutings(edges, farNodes);
    const clkPath = orthogonalPath(edges[4], farNodes, routings.get('clk'));
    const enPath = orthogonalPath(edges[5], farNodes, routings.get('en'));
    const middleXOf = (path: string) => path.split(' ')[2];
    expect(middleXOf(clkPath)).not.toBe(middleXOf(enPath));
  });

  it("keeps a clock port's fanout leaving from one point instead of spreading it down the port's face like unrelated signals", () => {
    // A `clk` port driving six flip-flops is one net with six loads, not six
    // different signals that happen to share a block. Spreading them across
    // slots down the port's height (the fallback meant for a genuine
    // multi-pin *cell* with no per-pin geometry) drew them converging from
    // six adjacent-but-distinct points before fanning out to wildly
    // different targets — reads as a tangle even though no two lines
    // actually overlapped.
    const clkPort: DiagramNode = {
      id: 'clk-port',
      label: 'clk',
      detail: '',
      kind: 'port',
      symbol: 'gate',
      statement: undefined,
      source: null,
      x: 0,
      y: 0,
      width: 20,
      height: 40,
      pins: [],
    };
    const ffs = ['r1', 'r2', 'r3', 'r4', 'i1', 'i2'].map((id, index) =>
      node(id, 300 + index * 50, index * 60),
    );
    const edges: DiagramEdge[] = ffs.map((ff) => ({
      id: `clk-${ff.id}`,
      net: 'clk',
      source: 'clk-port',
      target: ff.id,
      path: '',
    }));

    const routings = edgeRoutings(edges, [clkPort, ...ffs]);
    const sourceYs = edges.map((edge) => {
      const path = orthogonalPath(edge, [clkPort, ...ffs], routings.get(edge.id));
      // The path's own first two points share the source Y — read it off
      // the "M x y" prefix.
      return path.split(' ')[2];
    });
    expect(new Set(sourceYs).size).toBe(1);
  });

  it('leaves the right edge and enters the left edge downstream', () => {
    const edge: DiagramEdge = {
      id: 'e',
      net: 'n',
      source: 'a',
      target: 'b',
      path: '',
    };
    const path = orthogonalPath(edge, nodes, undefined);

    // Starts at a's right edge (x=100), ends at b's left edge (x=300).
    expect(path.startsWith('M 100 ')).toBe(true);
    expect(path.endsWith('L 300 30')).toBe(true);
  });

  it('detours around the blocks when the load sits upstream of its driver', () => {
    const reversed = [node('a', 300, 0), node('b', 0, 0)];
    const edge: DiagramEdge = {
      id: 'e',
      net: 'n',
      source: 'a',
      target: 'b',
      path: '',
    };
    const path = orthogonalPath(edge, reversed, undefined);

    // A straight two-bend path cannot avoid crossing the blocks here.
    expect(path.split('L').length).toBeGreaterThan(4);
  });

  it("connects to a pin's own x, not the node's full width, when the node reserves a net-name band past it", () => {
    // A cell whose net-name band makes its node wider than its own drawn
    // body — the pin sits at the body edge (60), well short of the node's
    // full width (140). Connecting to the outer edge instead of the pin
    // would run the wire straight through where that band's net name is
    // printed, well past the pin it's supposed to stop at.
    const withBand: DiagramNode = {
      id: 'c',
      label: 'c',
      detail: '',
      kind: 'cell',
      source: null,
      x: 0,
      y: 0,
      width: 140,
      height: 60,
      pins: [
        {
          id: 'c.out',
          name: 'y',
          net: 'sig',
          direction: 'output',
          bits: 1,
          side: 'right',
          x: 60,
          y: 30,
        },
      ],
    };
    const target = node('t', 300, 0);
    const edge: DiagramEdge = {
      id: 'e',
      net: 'sig',
      source: 'c',
      target: 't',
      sourcePinId: 'c.out',
      path: '',
    };

    const path = orthogonalPath(edge, [withBand, target], undefined);
    expect(path.startsWith('M 60 30')).toBe(true);
  });

  it("enters a bottom-side pin (a mux's sel) from underneath, never crossing the block's own body", () => {
    // The driver sits above and to the left of the mux, so a naive
    // straight line into the pin would cut straight through the shape.
    const driver = node('drv', 0, 0);
    const mux: DiagramNode = {
      id: 'mx',
      label: 'MUX',
      detail: '',
      kind: 'cell',
      symbol: 'mux',
      source: null,
      x: 200,
      y: 100,
      width: 100,
      height: 88,
      pins: [
        {
          id: 'mx.sel',
          name: 'sel',
          net: 'sel_sig',
          direction: 'input',
          bits: 1,
          side: 'bottom',
          x: 50,
          y: 60,
        },
      ],
    };
    const edge: DiagramEdge = {
      id: 'e',
      net: 'sel_sig',
      source: 'drv',
      target: 'mx',
      targetPinId: 'mx.sel',
      path: '',
    };

    const path = orthogonalPath(edge, [driver, mux], undefined);

    // Ends going *up* into the pin (y decreasing on the final segment),
    // approaching from below the block's full height (100+88=188), not
    // from the side and not through the shape's own interior.
    const segments = path.split('L').map((s) => s.trim());
    const last = segments[segments.length - 1].split(/\s+/).map(Number);
    expect(last).toEqual([250, 160]); // mux.x + sel.x, mux.y + sel.y
    const secondLast = segments[segments.length - 2].split(/\s+/).map(Number);
    expect(secondLast[1]).toBeGreaterThan(188); // clear of the block's own bottom edge
  });

  it('never collapses the layout below a usable size', () => {
    const layout = routeDiagram(nodes, [], 10, 10);
    expect(layout.width).toBeGreaterThanOrEqual(600);
    expect(layout.height).toBeGreaterThanOrEqual(360);
  });

  it('re-routes only the wires touching a dragged block', () => {
    const edges: DiagramEdge[] = [
      { id: 'e1', net: 'n1', source: 'a', target: 'b', path: '' },
      { id: 'e2', net: 'n2', source: 'c', target: 'd', path: '' },
    ];
    const withExtra = [...nodes, node('c', 0, 200), node('d', 300, 200)];
    const layout = routeDiagram(withExtra, edges, 800, 400);
    const moved = moveDiagramNode(layout, 'a', 40, 40);

    expect(moved.nodes.find((n) => n.id === 'a')).toMatchObject({
      x: 40,
      y: 40,
    });
    // The unrelated wire keeps its path.
    expect(moved.edges.find((e) => e.id === 'e2')?.path).toBe(layout.edges.find((e) => e.id === 'e2')?.path);
    expect(moved.edges.find((e) => e.id === 'e1')?.path).not.toBe(
      layout.edges.find((e) => e.id === 'e1')?.path,
    );
  });

  it('never places a dragged block at negative coordinates', () => {
    const layout = routeDiagram(nodes, [], 800, 400);
    const moved = moveDiagramNode(layout, 'a', -500, -500);

    expect(moved.nodes.find((n) => n.id === 'a')).toMatchObject({ x: 0, y: 0 });
  });
});

describe('buildSymbol', () => {
  const symbol = buildSymbol(PIPELINE);

  it('puts inputs on the left and outputs on the right', () => {
    expect(symbol.pins.filter((pin) => pin.side === 'left')).toHaveLength(2);
    expect(symbol.pins.filter((pin) => pin.side === 'right')).toHaveLength(1);
  });

  it('reports the interface counts', () => {
    expect(symbol.inputCount).toBe(2);
    expect(symbol.outputCount).toBe(1);
    expect(symbol.instanceCount).toBe(2);
  });

  it('is large enough to hold its own name', () => {
    expect(symbol.blockWidth).toBeGreaterThanOrEqual(280);
    expect(symbol.height).toBeGreaterThan(symbol.blockHeight);
  });

  it('spaces pin rows evenly and inside the block', () => {
    const left = symbol.pins.filter((pin) => pin.side === 'left');
    expect(left[1].y).toBeGreaterThan(left[0].y);
    expect(left[0].y).toBeGreaterThan(symbol.headerY);
  });
});

describe('moduleSourceFiles', () => {
  it('collects the module and every module it instantiates', () => {
    expect(moduleSourceFiles(MODULES, 'pipe')).toEqual(['rtl/pipe.v', 'rtl/comb.v', 'rtl/reg1.v']);
  });

  it('returns nothing for an unknown top module', () => {
    expect(moduleSourceFiles(MODULES, 'nope')).toEqual([]);
  });

  it('terminates on a recursive instantiation', () => {
    const recursive: RtlModule = {
      ...COMB,
      instances: [
        {
          id: 'self',
          name: 'self',
          moduleType: 'comb',
          source: null,
          connections: [],
        },
      ],
    };
    expect(() => moduleSourceFiles([recursive], 'comb')).not.toThrow();
  });
});
