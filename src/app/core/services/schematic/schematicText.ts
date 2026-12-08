import type { DiagramPin } from '../../domain/models/schematic';

/**
 * Text measurement for block sizing.
 *
 * Blocks are sized from measured text rather than a per-character guess. A
 * guess is what let a long identifier run past its block edge and into the
 * labels beside it, so every width in the schematic starts here.
 */

const MONO_STACK = `ui-monospace, 'SF Mono', 'Cascadia Mono', 'Roboto Mono', monospace`;

export const NODE_LABEL_FONT = `600 12px ${MONO_STACK}`;
export const NODE_DETAIL_FONT = `400 10px ${MONO_STACK}`;
export const PIN_LABEL_FONT = `400 8.5px ${MONO_STACK}`;
export const SYMBOL_NAME_FONT = `600 14px ${MONO_STACK}`;
export const SYMBOL_PIN_FONT = `400 11.5px ${MONO_STACK}`;
/** The operator glyph a logic cell prints in the middle of its symbol. */
export const CELL_GLYPH_FONT = `600 15px ${MONO_STACK}`;

const textWidths = new Map<string, number>();
let measuringContext: CanvasRenderingContext2D | null | undefined;

function measuringCanvas(): CanvasRenderingContext2D | null {
  if (measuringContext === undefined) {
    measuringContext =
      typeof document === 'undefined' ? null : (document.createElement('canvas').getContext('2d') ?? null);
  }
  return measuringContext;
}

/** Width of a string once drawn. Memoised: layout measures the same names repeatedly. */
export function textWidth(value: string, font: string): number {
  if (!value) return 0;

  const key = `${font} ${value}`;
  const cached = textWidths.get(key);
  if (cached !== undefined) return cached;

  const context = measuringCanvas();
  const width = context
    ? ((context.font = font), context.measureText(value).width)
    : // Without a DOM (tests, SSR), fall back to the monospace advance.
      value.length * fontSizeOf(font) * 0.6;

  textWidths.set(key, width);
  return width;
}

function fontSizeOf(font: string): number {
  return Number.parseFloat(/(\d+(?:\.\d+)?)px/.exec(font)?.[1] ?? '12');
}

/** Shortens a name with an ellipsis when its block cannot hold all of it. */
export function fitText(value: string, maxWidth: number, font: string): string {
  if (maxWidth <= 0) return '';
  if (textWidth(value, font) <= maxWidth) return value;

  let fits = 0;
  let excess = value.length;
  while (fits < excess) {
    const middle = Math.ceil((fits + excess) / 2);
    if (textWidth(`${value.slice(0, middle)}…`, font) <= maxWidth) fits = middle;
    else excess = middle - 1;
  }
  return fits > 0 ? `${value.slice(0, fits)}…` : '';
}

export function busLabel(bits: number): string {
  return bits > 1 ? `[${bits - 1}:0]` : '';
}

export function pinText(pin: Pick<DiagramPin, 'name' | 'bits'>): string {
  return `${pin.name}${busLabel(pin.bits)}`;
}

export function sideNets(pins: readonly DiagramPin[], side: 'left' | 'right'): string[] {
  return pins.filter((pin) => pin.side === side).map((pin) => pin.net);
}

export function widestPinText(pins: readonly DiagramPin[], side: 'left' | 'right'): number {
  return pins.reduce(
    (widest, pin) => (pin.side === side ? Math.max(widest, textWidth(pinText(pin), PIN_LABEL_FONT)) : widest),
    0,
  );
}

/** Distance from a block edge to the text inside it. */
export const NODE_TEXT_PAD = 12;
/** The drill-down chevron plus the gap the block name must leave for it. */
export const NODE_CHEVRON = 26;
/** Distance from a pin stub to the start of its name. */
export const PIN_LABEL_INSET = 8;
/** Stub drawn between the block edge and the pin marker. */
export const INSTANCE_STUB = 12;
/** Gap between the pin marker and the net name printed beside it. */
export const NET_LABEL_GAP = 5;
/** Ceiling on a net name printed beside a pin. */
export const NET_LABEL_MAX = 150;
/** Clear space kept between the two facing columns of pin names. */
export const PIN_LABEL_GUTTER = 22;
export const PORT_NODE_MIN_WIDTH = 128;
export const INSTANCE_NODE_MIN_WIDTH = 190;
/** Ceiling so one very long identifier cannot stretch the whole layout. */
export const NODE_MAX_WIDTH = 460;

/**
 * Room one side of a block reserves for the net names printed outside it.
 *
 * Wires terminate at the outer edge of this band, so nothing is drawn over a
 * neighbouring block.
 */
export function netBandWidth(nets: readonly string[]): number {
  if (nets.length === 0) return 0;

  const widest = nets.reduce((maximum, net) => Math.max(maximum, textWidth(net, PIN_LABEL_FONT)), 0);
  return INSTANCE_STUB + NET_LABEL_GAP + Math.min(widest, NET_LABEL_MAX);
}

export function clampNodeWidth(width: number, minimum: number): number {
  return Math.round(Math.max(minimum, Math.min(NODE_MAX_WIDTH, width)));
}

export interface BodyBox {
  readonly x: number;
  readonly width: number;
}

/** A node's own drawn shape, minus the net-name bands on either side of it —
 * where its box/outline/gate silhouette should actually be drawn, so a net
 * name printed in its band reads as *outside* the shape instead of inside a
 * box that was drawn to include that band. */
export function nodeBodyBox(width: number, pins: readonly DiagramPin[]): BodyBox {
  const left = netBandWidth(sideNets(pins, 'left'));
  const right = netBandWidth(sideNets(pins, 'right'));
  return { x: left, width: Math.max(0, width - left - right) };
}
