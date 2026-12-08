/**
 * Classic ANSI/MIL-STD gate silhouettes — AND's flat-back D-shape, OR/XOR's
 * concave-back shield, NOT's bubble-tipped triangle — drawn as SVG paths
 * instead of a labelled rectangle. Only cells classified `symbol: 'gate'`
 * (see `rtl_logic.py`'s `_cell_symbol`) use these; mux keeps its own
 * trapezoid, and every other symbol (register, arithmetic, compare, shift,
 * instance, generic) keeps a plain rectangle.
 */

export type GateShapeKind = 'and' | 'or' | 'xor' | 'not' | 'nand' | 'nor' | 'xnor';

/** A gate's own output-tip bubble, for the NOT-family shapes — drawn as a
 * separate `<circle>` rather than folded into the path, so its fill can
 * match the canvas background exactly (a "hole" punched in the wire, not a
 * filled dot). */
export interface GateBubble {
  readonly cx: number;
  readonly cy: number;
  readonly r: number;
}

export interface GateShape {
  /** The filled gate body. */
  readonly path: string;
  /** XOR/XNOR's second back-curve — drawn as its own unfilled stroke
   * alongside `path`, never merged into it: an open subpath sharing one
   * filled `<path>` with a closed one would fill the sliver between them,
   * not just outline it. */
  readonly extraStroke?: string;
  readonly bubble?: GateBubble;
}

const BUBBLE_RADIUS = 4;

/** Which silhouette a cell's raw Yosys type maps to, or `null` for anything
 * that isn't a recognized boolean gate (arithmetic, compare, shift, ... —
 * those keep the plain rectangle). Order matters: `xnor`/`nand`/`nor` must
 * be checked before the plainer `xor`/`and`/`or` they each contain. */
export function gateShapeKind(cellType: string | undefined): GateShapeKind | null {
  if (!cellType) return null;
  const type = cellType.toLowerCase();
  if (type.includes('xnor')) return 'xnor';
  if (type.includes('xor')) return 'xor';
  if (type.includes('nand')) return 'nand';
  if (type.includes('nor')) return 'nor';
  if (type.includes('and')) return 'and';
  // `$reduce_bool`/`$logic_or`/`$reduce_or` all read as "is any bit true" —
  // an OR in every sense that matters for a symbol.
  if (type.includes('or') || type.includes('bool')) return 'or';
  if (type.includes('not')) return 'not';
  return null;
}

function andPath(x: number, w: number, h: number): string {
  const straight = w * 0.55;
  return `M ${x} 0 H ${x + straight} A ${w - straight} ${h / 2} 0 0 1 ${x + straight} ${h} H ${x} Z`;
}

/** The OR/XOR family's concave back — pulled in by a quadratic curve rather
 * than left flat, which is what makes it read as OR instead of AND. */
function orBackPath(x: number, w: number, h: number): string {
  const tipX = x + w;
  const backCurve = w * 0.28;
  return (
    `M ${x} 0 Q ${x + backCurve} ${h / 2} ${x} ${h} ` +
    `Q ${x + w * 0.7} ${h} ${tipX} ${h / 2} ` +
    `Q ${x + w * 0.7} 0 ${x} 0 Z`
  );
}

/** A second curve just outside the OR shape's own back — the one visual
 * difference that turns an OR into an XOR. Drawn as its own open path
 * alongside (not part of) the filled OR body. */
function xorBackStroke(x: number, w: number, h: number): string {
  const backCurve = w * 0.28;
  const offset = w * 0.12;
  return `M ${x - offset} 0 Q ${x + backCurve - offset} ${h / 2} ${x - offset} ${h}`;
}

function notPath(x: number, w: number, h: number): string {
  const tipInset = BUBBLE_RADIUS * 2 + 1;
  return `M ${x} 0 L ${x} ${h} L ${x + w - tipInset} ${h / 2} Z`;
}

/** The gate's own drawing, positioned within `[bodyX, bodyX + width]` ×
 * `[0, height]` — the same body box every other cell's shape/box is drawn
 * in, so a gate's pins line up with its silhouette exactly like they do
 * with a plain rectangle. */
export function gateShape(kind: GateShapeKind, bodyX: number, width: number, height: number): GateShape {
  const bubbleAt = (cx: number): GateBubble => ({
    cx,
    cy: height / 2,
    r: BUBBLE_RADIUS,
  });

  switch (kind) {
    case 'and':
      return { path: andPath(bodyX, width, height) };
    case 'nand':
      return {
        path: andPath(bodyX, width, height),
        bubble: bubbleAt(bodyX + width + BUBBLE_RADIUS),
      };
    case 'or':
      return { path: orBackPath(bodyX, width, height) };
    case 'nor':
      return {
        path: orBackPath(bodyX, width, height),
        bubble: bubbleAt(bodyX + width + BUBBLE_RADIUS),
      };
    case 'xor':
      return {
        path: orBackPath(bodyX, width, height),
        extraStroke: xorBackStroke(bodyX, width, height),
      };
    case 'xnor':
      return {
        path: orBackPath(bodyX, width, height),
        extraStroke: xorBackStroke(bodyX, width, height),
        bubble: bubbleAt(bodyX + width + BUBBLE_RADIUS),
      };
    case 'not':
      return {
        path: notPath(bodyX, width, height),
        bubble: bubbleAt(bodyX + width - BUBBLE_RADIUS),
      };
    default:
      return { path: andPath(bodyX, width, height) };
  }
}
