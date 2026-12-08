import type { RtlModule, RtlPort } from '../../domain/models/schematic';
import { modulePinId } from '../../domain/models/schematic';
import { SYMBOL_NAME_FONT, SYMBOL_PIN_FONT, textWidth } from './schematicText';

/**
 * Black-box symbol of a module: its name, inputs on the left, outputs on the
 * right.
 *
 * This is what a collapsed hierarchy level shows. It is laid out arithmetically
 * rather than by the graph engine — there is exactly one block, and the pin rows
 * are evenly spaced.
 */

const SYMBOL_PAD = 44;
const SYMBOL_STUB = 52;
const SYMBOL_HEADER = 42;
const SYMBOL_ROW = 28;
const SYMBOL_BODY_PAD = 18;
/** Distance from the block edge to a pin name. */
const SYMBOL_NAME_PAD = 14;
/** Clear space kept between the input and output name columns. */
const SYMBOL_NAME_GUTTER = 32;
const SYMBOL_MIN_WIDTH = 280;
const SYMBOL_MAX_WIDTH = 720;

export interface SymbolPin {
  readonly id: string;
  readonly name: string;
  readonly direction: 'input' | 'output' | 'inout';
  readonly bits: number;
  readonly side: 'left' | 'right';
  readonly y: number;
  readonly stubOuterX: number;
  readonly stubInnerX: number;
  readonly stubMidX: number;
  readonly labelX: number;
  readonly anchor: 'start' | 'end';
}

export interface SymbolLayout {
  readonly width: number;
  readonly height: number;
  readonly name: string;
  readonly x: number;
  readonly y: number;
  readonly blockWidth: number;
  readonly blockHeight: number;
  readonly headerY: number;
  readonly pinLabelWidth: number;
  readonly pins: readonly SymbolPin[];
  readonly inputCount: number;
  readonly outputCount: number;
  readonly instanceCount: number;
}

export function buildSymbol(module: RtlModule): SymbolLayout {
  const left = module.ports.filter((port) => port.direction === 'input');
  const right = module.ports.filter((port) => port.direction !== 'input');
  const rows = Math.max(left.length, right.length, 1);

  const blockHeight = SYMBOL_HEADER + SYMBOL_BODY_PAD * 2 + rows * SYMBOL_ROW;

  const widest = (ports: readonly RtlPort[]) =>
    ports.reduce((maximum, port) => Math.max(maximum, textWidth(port.name, SYMBOL_PIN_FONT)), 0);
  const widestLeft = widest(left);
  const widestRight = widest(right);

  const blockWidth = Math.min(
    SYMBOL_MAX_WIDTH,
    Math.max(
      SYMBOL_MIN_WIDTH,
      textWidth(module.name, SYMBOL_NAME_FONT) + SYMBOL_NAME_PAD * 4,
      widestLeft + widestRight + SYMBOL_NAME_PAD * 2 + SYMBOL_NAME_GUTTER,
    ),
  );

  // Each column keeps its share of the row once the block hits its ceiling.
  const namesRoom = blockWidth - SYMBOL_NAME_PAD * 2 - SYMBOL_NAME_GUTTER;
  const pinLabelWidth = widestLeft + widestRight <= namesRoom ? namesRoom : Math.max(0, namesRoom / 2);

  const x = SYMBOL_PAD + SYMBOL_STUB;
  const y = SYMBOL_PAD;
  const rowY = (index: number) => y + SYMBOL_HEADER + SYMBOL_BODY_PAD + SYMBOL_ROW / 2 + index * SYMBOL_ROW;

  const pins: SymbolPin[] = [
    ...left.map((port, index) => ({
      id: modulePinId(port.name),
      name: port.name,
      direction: port.direction,
      bits: port.bits.length,
      side: 'left' as const,
      y: rowY(index),
      stubOuterX: x - SYMBOL_STUB,
      stubInnerX: x,
      stubMidX: x - SYMBOL_STUB / 2,
      labelX: x + SYMBOL_NAME_PAD,
      anchor: 'start' as const,
    })),
    ...right.map((port, index) => ({
      id: modulePinId(port.name),
      name: port.name,
      direction: port.direction,
      bits: port.bits.length,
      side: 'right' as const,
      y: rowY(index),
      stubOuterX: x + blockWidth + SYMBOL_STUB,
      stubInnerX: x + blockWidth,
      stubMidX: x + blockWidth + SYMBOL_STUB / 2,
      labelX: x + blockWidth - SYMBOL_NAME_PAD,
      anchor: 'end' as const,
    })),
  ];

  return {
    width: blockWidth + (SYMBOL_PAD + SYMBOL_STUB) * 2,
    height: blockHeight + SYMBOL_PAD * 2,
    name: module.name,
    x,
    y,
    blockWidth,
    blockHeight,
    headerY: y + SYMBOL_HEADER,
    pinLabelWidth,
    pins,
    inputCount: left.length,
    outputCount: right.length,
    instanceCount: module.instances.length,
  };
}
