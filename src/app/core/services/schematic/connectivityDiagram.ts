import type {
  DiagramEdge,
  DiagramLayout,
  DiagramNode,
  DiagramPin,
  PinTransition,
  RtlConnection,
  RtlInstance,
  RtlModule,
  RtlPort,
} from '../../domain/models/schematic';
import { instanceNodeId, instancePinId, modulePinId, portNodeId } from '../../domain/models/schematic';
import { routeDiagram } from './edgeRouting';
import { intersectBits, intersects } from './tracing';
import {
  INSTANCE_NODE_MIN_WIDTH,
  NODE_CHEVRON,
  NODE_DETAIL_FONT,
  NODE_LABEL_FONT,
  NODE_TEXT_PAD,
  PIN_LABEL_FONT,
  PIN_LABEL_GUTTER,
  PIN_LABEL_INSET,
  PORT_NODE_MIN_WIDTH,
  busLabel,
  clampNodeWidth,
  netBandWidth,
  textWidth,
} from './schematicText';

/**
 * Connectivity view: one module's ports and child instances, wired by net.
 *
 * Node sizes are computed here rather than in the view so the layout engine is
 * given true dimensions — a block sized after layout would overlap its
 * neighbours or leave the wires terminating in mid-air.
 */

const INSTANCE_PIN_HEADER = 50;
const INSTANCE_PIN_ROW = 18;
const INSTANCE_PIN_BOTTOM = 12;
const PORT_NODE_HEIGHT = 48;

interface Endpoint {
  readonly nodeId: string;
  readonly pinId: string;
  readonly bits: readonly string[];
  readonly direction: 'driver' | 'load' | 'both';
}

/** Layout options handed to ELK for the connectivity graph. */
export const CONNECTIVITY_LAYOUT_OPTIONS: Readonly<Record<string, string>> = {
  'elk.algorithm': 'layered',
  'elk.direction': 'RIGHT',
  'elk.spacing.nodeNode': '48',
  'elk.layered.spacing.nodeNodeBetweenLayers': '90',
  'elk.edgeRouting': 'ORTHOGONAL',
  'elk.padding': '[top=52,left=52,bottom=52,right=52]',
};

export const portDetail = (port: RtlPort): string => `${port.direction} · ${port.bits.length} bit`;

const connectionText = (connection: RtlConnection): string =>
  `${connection.port}${busLabel(connection.bits.length)}`;

export const instanceInputs = (instance: RtlInstance): readonly RtlConnection[] =>
  instance.connections.filter((connection) => connection.direction === 'input');

export const instanceOutputs = (instance: RtlInstance): readonly RtlConnection[] =>
  instance.connections.filter((connection) => connection.direction !== 'input');

export function portNodeWidth(port: RtlPort): number {
  return clampNodeWidth(
    Math.max(textWidth(port.name, NODE_LABEL_FONT), textWidth(portDetail(port), NODE_DETAIL_FONT)) +
      NODE_TEXT_PAD * 2,
    PORT_NODE_MIN_WIDTH,
  );
}

/** Wide enough for the header, the module type and both columns of port names. */
export function instanceBodyWidth(instance: RtlInstance): number {
  const widest = (connections: readonly RtlConnection[]) =>
    connections.reduce(
      (maximum, connection) => Math.max(maximum, textWidth(connectionText(connection), PIN_LABEL_FONT)),
      0,
    );

  return clampNodeWidth(
    Math.max(
      textWidth(instance.name, NODE_LABEL_FONT) + NODE_TEXT_PAD + NODE_CHEVRON,
      textWidth(instance.moduleType, NODE_DETAIL_FONT) + NODE_TEXT_PAD * 2,
      widest(instanceInputs(instance)) +
        widest(instanceOutputs(instance)) +
        PIN_LABEL_INSET * 2 +
        PIN_LABEL_GUTTER,
    ),
    INSTANCE_NODE_MIN_WIDTH,
  );
}

/** The block plus the bands its net names occupy: what the layout engine sees. */
export function instanceNodeWidth(instance: RtlInstance): number {
  return (
    netBandWidth(instanceInputs(instance).map((connection) => connection.name)) +
    instanceBodyWidth(instance) +
    netBandWidth(instanceOutputs(instance).map((connection) => connection.name))
  );
}

export function instanceNodeHeight(instance: RtlInstance): number {
  const rows = Math.max(instanceInputs(instance).length, instanceOutputs(instance).length, 1);
  return Math.max(64, INSTANCE_PIN_HEADER + rows * INSTANCE_PIN_ROW + INSTANCE_PIN_BOTTOM);
}

export function instancePins(instance: RtlInstance): DiagramPin[] {
  const inputs = instanceInputs(instance);
  const outputs = instanceOutputs(instance);
  const bodyX = netBandWidth(inputs.map((connection) => connection.name));
  const bodyWidth = instanceBodyWidth(instance);

  const pin = (connection: RtlConnection, index: number, side: 'left' | 'right'): DiagramPin => ({
    id: instancePinId(instance.id, connection.port),
    name: connection.port,
    net: connection.name,
    direction: connection.direction,
    bits: connection.bits.length,
    side,
    x: side === 'left' ? bodyX : bodyX + bodyWidth,
    y: INSTANCE_PIN_HEADER + index * INSTANCE_PIN_ROW,
  });

  return [
    ...inputs.map((connection, index) => pin(connection, index, 'left')),
    ...outputs.map((connection, index) => pin(connection, index, 'right')),
  ];
}

/** A node handed to the layout engine, before placement. */
export interface LayoutGraphNode {
  readonly id: string;
  readonly width: number;
  readonly height: number;
  readonly layoutOptions?: Readonly<Record<string, string>>;
}

/** Node geometry for the layout engine, before placement. */
export function connectivityGraphNodes(module: RtlModule): LayoutGraphNode[] {
  return [
    ...module.ports.map((port) => ({
      id: portNodeId(port.name),
      width: portNodeWidth(port),
      height: PORT_NODE_HEIGHT,
      layoutOptions: {
        // Inputs on the far left, outputs on the far right, so the diagram
        // reads in the direction the signals flow.
        'org.eclipse.elk.layered.layering.layerConstraint': port.direction === 'input' ? 'FIRST' : 'LAST',
      },
    })),
    ...module.instances.map((instance) => ({
      id: instanceNodeId(instance.id),
      width: instanceNodeWidth(instance),
      height: instanceNodeHeight(instance),
    })),
  ];
}

/**
 * One wire per driver/load pair on each net.
 *
 * A net with one driver and four loads becomes four edges: the router can then
 * give each its own lane, and tracing can follow one branch without lighting up
 * the others.
 */
export function connectivityEdges(module: RtlModule): Omit<DiagramEdge, 'path'>[] {
  const edges: Omit<DiagramEdge, 'path'>[] = [];

  for (const net of module.nets) {
    const endpoints = endpointsForNet(module, net.bits);
    const drivers = endpoints.filter((endpoint) => endpoint.direction !== 'load');
    const loads = endpoints.filter((endpoint) => endpoint.direction !== 'driver');
    let sequence = 0;

    for (const driver of drivers) {
      for (const load of loads) {
        if (driver.nodeId === load.nodeId) continue;

        edges.push({
          id: `net:${net.name}:${sequence++}`,
          net: net.name,
          source: driver.nodeId,
          target: load.nodeId,
          sourcePinId: driver.pinId,
          targetPinId: load.pinId,
          bits: intersectBits(net.bits, driver.bits, load.bits),
        });
      }
    }
  }
  return edges;
}

/**
 * Everything attached to a net.
 *
 * A module *input* drives the nets inside it and a module *output* loads them —
 * the direction is inverted relative to the instance ports, because the view is
 * looking outward from inside the module.
 */
export function endpointsForNet(module: RtlModule, bits: readonly string[]): Endpoint[] {
  const endpoints: Endpoint[] = [];

  for (const port of module.ports) {
    if (!intersects(port.bits, bits)) continue;
    endpoints.push({
      nodeId: portNodeId(port.name),
      pinId: modulePinId(port.name),
      bits: intersectBits(port.bits, bits),
      direction: port.direction === 'input' ? 'driver' : port.direction === 'output' ? 'load' : 'both',
    });
  }

  for (const instance of module.instances) {
    for (const connection of instance.connections) {
      if (!intersects(connection.bits, bits)) continue;
      endpoints.push({
        nodeId: instanceNodeId(instance.id),
        pinId: instancePinId(instance.id, connection.port),
        bits: intersectBits(connection.bits, bits),
        direction:
          connection.direction === 'output' ? 'driver' : connection.direction === 'input' ? 'load' : 'both',
      });
    }
  }

  return endpoints.filter(
    (endpoint, index) =>
      endpoints.findIndex(
        (other) =>
          other.nodeId === endpoint.nodeId &&
          other.pinId === endpoint.pinId &&
          other.direction === endpoint.direction,
      ) === index,
  );
}

/** Exact input-to-output arcs for every instance whose module is resolved. */
export function instancePinTransitions(module: RtlModule, modules: readonly RtlModule[]): PinTransition[] {
  const transitions: PinTransition[] = [];

  for (const instance of module.instances) {
    const child = modules.find((candidate) => candidate.name === instance.moduleType);
    if (!child) continue;

    // An unresolved or dependency-free leaf stays a conservative black box:
    // emitting no transitions lets the trace pass through any pin.
    const dependencies = child.dependencies ?? [];
    if (dependencies.length === 0) continue;

    const inputs = instance.connections.filter((connection) => connection.direction !== 'output');
    const outputs = instance.connections.filter((connection) => connection.direction !== 'input');

    for (const output of outputs) {
      const dependency = dependencies.find((entry) => entry.output === output.port);
      if (!dependency) continue;

      for (const input of inputs) {
        if (!dependency.inputs.includes(input.port)) continue;

        transitions.push({
          nodeId: instanceNodeId(instance.id),
          inputPinId: instancePinId(instance.id, input.port),
          outputPinId: instancePinId(instance.id, output.port),
          inputBits: input.bits,
          outputBits: output.bits,
          sequential: dependency.kind === 'register' || dependency.kind === 'latch',
        });
      }
    }
  }
  return transitions;
}

/** Metadata for every node, keyed by id, ready to merge with placement. */
export function connectivityNodeMetadata(
  module: RtlModule,
): Map<string, Omit<DiagramNode, 'x' | 'y' | 'width' | 'height'>> {
  const metadata = new Map<string, Omit<DiagramNode, 'x' | 'y' | 'width' | 'height'>>();

  for (const port of module.ports) {
    metadata.set(portNodeId(port.name), {
      id: portNodeId(port.name),
      label: port.name,
      detail: portDetail(port),
      kind: 'port',
      direction: port.direction,
      source: module.source,
      pins: [],
    });
  }

  for (const instance of module.instances) {
    metadata.set(instanceNodeId(instance.id), {
      id: instanceNodeId(instance.id),
      label: instance.name,
      detail: instance.moduleType,
      kind: 'instance',
      moduleType: instance.moduleType,
      source: instance.source,
      pins: instancePins(instance),
    });
  }
  return metadata;
}

/** Placement (from ELK) + metadata + routing → a drawable layout. */
export function buildConnectivityLayout(
  module: RtlModule,
  modules: readonly RtlModule[],
  placement: {
    readonly width?: number;
    readonly height?: number;
    readonly children?: readonly {
      id: string;
      x?: number;
      y?: number;
      width?: number;
      height?: number;
    }[];
  },
): DiagramLayout {
  const metadata = connectivityNodeMetadata(module);

  const nodes = (placement.children ?? []).flatMap<DiagramNode>((placed) => {
    const entry = metadata.get(placed.id);
    return entry
      ? [
          {
            ...entry,
            x: placed.x ?? 0,
            y: placed.y ?? 0,
            width: placed.width ?? 120,
            height: placed.height ?? 48,
          },
        ]
      : [];
  });

  const edges = connectivityEdges(module).map((edge) => ({
    ...edge,
    path: '',
  }));

  return {
    ...routeDiagram(nodes, edges, placement.width, placement.height),
    transitions: instancePinTransitions(module, modules),
  };
}

/**
 * The files a module is built from: its own, plus every module it instantiates,
 * transitively.
 *
 * Yosys compiles everything it is handed, and a workspace normally holds
 * testbench and analog sources that would fail, so it is given only what this
 * module actually needs.
 */
export function moduleSourceFiles(modules: readonly RtlModule[], top: string): string[] {
  const byName = new Map(modules.map((module) => [module.name, module]));
  const files: string[] = [];
  const visited = new Set<string>();
  const queue = [top];

  while (queue.length) {
    const name = queue.shift()!;
    if (visited.has(name)) continue;
    visited.add(name);

    const module = byName.get(name);
    if (!module) continue;

    const file = module.source?.path;
    if (file && !files.includes(file)) files.push(file);
    for (const instance of module.instances) queue.push(instance.moduleType);
  }
  return files;
}
