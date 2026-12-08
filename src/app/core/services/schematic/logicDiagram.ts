import type {
  DiagramEdge,
  DiagramLayout,
  DiagramNode,
  DiagramPin,
  PinTransition,
  RtlLogic,
  RtlLogicCell,
  RtlLogicPin,
  RtlLogicPort,
} from '../../domain/models/schematic';
import { logicPinId } from '../../domain/models/schematic';
import { routeDiagram } from './edgeRouting';
import type { LayoutGraphNode } from './connectivityDiagram';
import {
  CELL_GLYPH_FONT,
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
 * Logic view: one module elaborated to cells — multiplexers, registers, gates.
 *
 * Cells are small and numerous compared with instance blocks, so they get their
 * own sizing constants and more generous layout spacing.
 */

/** Room above the first pin row, where a cell prints its label. */
const CELL_HEADER = 34;
/** Same, for a cell whose header prints a *second* line underneath the
 * label — an instance's own module type (drawn at y=39, `RtlSchematicCanvas`'s
 * `PlainNodeBody`), or a register's driven-signal name (`cellName`, y=31).
 * `CELL_HEADER` alone left that second line landing right on top of the
 * first pin row instead of clearing it — and even the first attempt at a
 * taller header (46) still only left ~1px of real clearance once the two
 * lines' own font ascent/descent are accounted for, close enough to read
 * as touching. 52 leaves a genuine gap below the taller of the two
 * (instance's own module-type line, the tighter case of the two). */
const CELL_HEADER_TALL = 52;
const CELL_PIN_ROW = 18;
const CELL_BOTTOM_PAD = 12;
const CELL_MIN_HEIGHT = 56;
const CELL_MIN_WIDTH = 104;
const PORT_NODE_HEIGHT = 40;

/** A multiplexer is drawn as a trapezoid, which needs room for its slope. */
export const MUX_SLOPE = 10;

/** Room below a mux's own drawn shape for its `sel` pin to enter from
 * underneath — a select line reads as choosing between the data inputs,
 * not as one more of them, so it's kept off their left-side column
 * entirely rather than just drawn in a different color there. */
export const MUX_SEL_STUB = 28;

export const LOGIC_LAYOUT_OPTIONS: Readonly<Record<string, string>> = {
  'elk.algorithm': 'layered',
  'elk.direction': 'RIGHT',
  'elk.spacing.nodeNode': '40',
  'elk.layered.spacing.nodeNodeBetweenLayers': '76',
  'elk.edgeRouting': 'ORTHOGONAL',
  'elk.padding': '[top=52,left=52,bottom=52,right=52]',
};

const pinText = (pin: RtlLogicPin): string => `${pin.name}${busLabel(pin.bits)}`;

/** A mux's own `sel` pin — labelled that way by the engine (see
 * `rtl_logic.py`'s `_PIN_LABELS`/`_PMUX_LABELS`) regardless of its raw
 * Yosys name (`S`), so this is reliable across `$mux`/`$pmux` alike. */
function muxSelPin(cell: RtlLogicCell): RtlLogicPin | undefined {
  if (cell.symbol !== 'mux') return undefined;
  return cell.pins.find((pin) => pin.direction === 'input' && pin.label === 'sel');
}

/** A mux's data inputs, `sel` excluded — it gets its own bottom-entry pin,
 * not a left-side row alongside them. */
function leftColumnPins(cell: RtlLogicCell): RtlLogicPin[] {
  const sel = muxSelPin(cell);
  return cell.pins.filter((pin) => pin.direction === 'input' && pin !== sel);
}

const pinNets = (cell: RtlLogicCell, direction: 'input' | 'output'): string[] =>
  (direction === 'input' ? leftColumnPins(cell) : cell.pins.filter((pin) => pin.direction === 'output')).map(
    (pin) => pin.net ?? pin.constant ?? '',
  );

export function logicPortNodeWidth(port: RtlLogicPort): number {
  return clampNodeWidth(
    textWidth(`${port.name}${busLabel(port.bits)}`, NODE_LABEL_FONT) + NODE_TEXT_PAD * 2,
    PORT_NODE_MIN_WIDTH,
  );
}

/** The drawn symbol, before the bands its net names need on either side. */
export function logicCellBodyWidth(cell: RtlLogicCell): number {
  const widest = (pins: readonly RtlLogicPin[]) =>
    pins.reduce((maximum, pin) => Math.max(maximum, textWidth(pinText(pin), PIN_LABEL_FONT)), 0);

  return clampNodeWidth(
    Math.max(
      textWidth(cell.label, CELL_GLYPH_FONT) + NODE_TEXT_PAD * 2,
      textWidth(cell.detail, NODE_DETAIL_FONT) + NODE_TEXT_PAD * 2,
      widest(leftColumnPins(cell)) +
        widest(cell.pins.filter((pin) => pin.direction === 'output')) +
        PIN_LABEL_INSET * 2 +
        PIN_LABEL_GUTTER,
    ),
    CELL_MIN_WIDTH,
  );
}

export function logicCellNodeWidth(cell: RtlLogicCell): number {
  return (
    netBandWidth(pinNets(cell, 'input')) + logicCellBodyWidth(cell) + netBandWidth(pinNets(cell, 'output'))
  );
}

/** Whether this cell prints a second header line (`RtlSchematicCanvas`'s
 * `PlainNodeBody`) that a tighter, single-line header wouldn't leave room
 * for — an instance's own module type always does; any other cell does
 * only when its driven signal happened to get a name (`cellName`). */
function hasTwoLineHeader(cell: RtlLogicCell): boolean {
  return cell.symbol === 'instance' || cell.name !== null;
}

function cellHeaderHeight(cell: RtlLogicCell): number {
  return hasTwoLineHeader(cell) ? CELL_HEADER_TALL : CELL_HEADER;
}

export function logicCellHeight(cell: RtlLogicCell): number {
  const rows = Math.max(
    leftColumnPins(cell).length,
    cell.pins.filter((pin) => pin.direction === 'output').length,
    1,
  );
  const shapeHeight = Math.max(
    CELL_MIN_HEIGHT,
    cellHeaderHeight(cell) + rows * CELL_PIN_ROW + CELL_BOTTOM_PAD,
  );
  return muxSelPin(cell) ? shapeHeight + MUX_SEL_STUB : shapeHeight;
}

/**
 * Inputs enter on the left and outputs leave on the right, in the order the
 * engine lists them — so a multiplexer's A/B/S rows keep the order the symbol
 * expects. A mux's `sel` is the one exception: it enters from underneath
 * the shape instead, in the room `logicCellHeight` reserves for it below
 * the data-input/output rows.
 */
export function logicCellPins(cell: RtlLogicCell): DiagramPin[] {
  const bodyX = netBandWidth(pinNets(cell, 'input'));
  const bodyWidth = logicCellBodyWidth(cell);
  const sel = muxSelPin(cell);
  const shapeHeight = sel ? logicCellHeight(cell) - MUX_SEL_STUB : logicCellHeight(cell);

  const header = cellHeaderHeight(cell);
  const build = (pins: readonly RtlLogicPin[], side: 'left' | 'right'): DiagramPin[] =>
    pins.map((pin, index) => ({
      id: logicPinId(cell.id, pin.name),
      // Identified by its engine name but drawn by its human label.
      name: pin.label,
      net: pin.net ?? pin.constant ?? '',
      direction: pin.direction,
      bits: pin.bits,
      side,
      x: side === 'left' ? bodyX : bodyX + bodyWidth,
      y: header + index * CELL_PIN_ROW,
    }));

  const pins = [
    ...build(leftColumnPins(cell), 'left'),
    ...build(
      cell.pins.filter((pin) => pin.direction === 'output'),
      'right',
    ),
  ];

  if (sel) {
    pins.push({
      id: logicPinId(cell.id, sel.name),
      name: sel.label,
      net: sel.net ?? sel.constant ?? '',
      direction: sel.direction,
      bits: sel.bits,
      side: 'bottom',
      x: bodyX + bodyWidth / 2,
      y: shapeHeight,
    });
  }

  return pins;
}

/** Node geometry for the layout engine. */
export function logicGraphNodes(logic: RtlLogic): LayoutGraphNode[] {
  return [
    ...logic.ports.map((port) => ({
      id: port.id,
      width: logicPortNodeWidth(port),
      height: PORT_NODE_HEIGHT,
      layoutOptions: {
        'org.eclipse.elk.layered.layering.layerConstraint': port.direction === 'input' ? 'FIRST' : 'LAST',
      },
    })),
    ...logic.cells.map((cell) => ({
      id: cell.id,
      width: logicCellNodeWidth(cell),
      height: logicCellHeight(cell),
    })),
  ];
}

export function logicGraphEdges(logic: RtlLogic) {
  const known = new Set([...logic.ports.map((p) => p.id), ...logic.cells.map((c) => c.id)]);

  return logic.connections
    .filter((connection) => known.has(connection.source) && known.has(connection.target))
    .map((connection) => ({
      id: connection.id,
      sources: [connection.source],
      targets: [connection.target],
    }));
}

/** Turns placement back into the nodes the view draws. */
export function logicNodes(
  logic: RtlLogic,
  placement: {
    readonly children?: readonly {
      id: string;
      x?: number;
      y?: number;
      width?: number;
      height?: number;
    }[];
  },
): DiagramNode[] {
  const geometry = new Map(
    (placement.children ?? []).map((child) => [
      child.id,
      {
        x: child.x ?? 0,
        y: child.y ?? 0,
        width: child.width ?? 0,
        height: child.height ?? 0,
      },
    ]),
  );

  const ports = logic.ports.flatMap<DiagramNode>((port) => {
    const box = geometry.get(port.id);
    return box
      ? [
          {
            id: port.id,
            label: port.name,
            detail: `${port.direction}${busLabel(port.bits) || ' · 1 bit'}`,
            kind: 'port' as const,
            direction: port.direction,
            source: null,
            pins: [],
            ...box,
          },
        ]
      : [];
  });

  const cells = logic.cells.flatMap<DiagramNode>((cell) => {
    const box = geometry.get(cell.id);
    return box
      ? [
          {
            id: cell.id,
            label: cell.label,
            detail: cell.statement ?? cell.detail,
            kind: 'cell' as const,
            symbol: cell.symbol,
            cellType: cell.type,
            ...(cell.name ? { cellName: cell.name } : {}),
            ...(cell.statement ? { statement: cell.statement } : {}),
            ...(cell.symbol === 'instance' ? { moduleType: cell.detail } : {}),
            source: cell.source,
            pins: logicCellPins(cell),
            ...box,
          },
        ]
      : [];
  });

  return [...ports, ...cells];
}

export function logicEdges(logic: RtlLogic, nodes: readonly DiagramNode[]): DiagramEdge[] {
  const known = new Set(nodes.map((node) => node.id));

  return logic.connections
    .filter((connection) => known.has(connection.source) && known.has(connection.target))
    .map((connection) => ({
      id: connection.id,
      net: connection.net,
      source: connection.source,
      target: connection.target,
      sourcePinId: logicPinId(connection.source, connection.sourcePin),
      targetPinId: logicPinId(connection.target, connection.targetPin),
      path: '',
    }));
}

/**
 * How a trace may cross each cell.
 *
 * Every input can affect every output at this level of abstraction; registers
 * and latches are marked so the caller can stop the cone at a sequential
 * boundary.
 */
export function logicPinTransitions(logic: RtlLogic): PinTransition[] {
  return logic.cells.flatMap((cell) => {
    const inputs = cell.pins.filter((pin) => pin.direction === 'input');
    const outputs = cell.pins.filter((pin) => pin.direction === 'output');

    return inputs.flatMap((input) =>
      outputs.map((output) => ({
        nodeId: cell.id,
        inputPinId: logicPinId(cell.id, input.name),
        outputPinId: logicPinId(cell.id, output.name),
        inputBits: [] as readonly string[],
        outputBits: [] as readonly string[],
        sequential: cell.symbol === 'register',
      })),
    );
  });
}

export function buildLogicLayout(
  logic: RtlLogic,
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
  const nodes = logicNodes(logic, placement);
  const edges = logicEdges(logic, nodes);

  return {
    ...routeDiagram(nodes, edges, placement.width, placement.height),
    transitions: logicPinTransitions(logic),
  };
}
