import { describe, expect, it } from 'vitest';
import type { RtlLogicCell } from '../../domain/models/schematic';
import { MUX_SEL_STUB, logicCellHeight, logicCellPins } from './logicDiagram';

const MUX_CELL: RtlLogicCell = {
  id: 'mx1',
  name: 'mx1',
  statement: null,
  label: 'MUX',
  detail: '$mux',
  type: '$mux',
  symbol: 'mux',
  source: null,
  pins: [
    {
      name: 'A',
      label: '0',
      direction: 'input',
      bits: 1,
      net: 'a',
      constant: null,
    },
    {
      name: 'B',
      label: '1',
      direction: 'input',
      bits: 1,
      net: 'b',
      constant: null,
    },
    {
      name: 'S',
      label: 'sel',
      direction: 'input',
      bits: 1,
      net: 'sel_sig',
      constant: null,
    },
    {
      name: 'Y',
      label: 'y',
      direction: 'output',
      bits: 1,
      net: 'y',
      constant: null,
    },
  ],
};

const GATE_CELL: RtlLogicCell = {
  id: 'g1',
  // Named, same as MUX_CELL — isolates the height comparison below to just
  // MUX_SEL_STUB's own effect, not also the two-line-header height a named
  // cell gets (see `hasTwoLineHeader`).
  name: 'g1',
  statement: null,
  label: '&',
  detail: '$and',
  type: '$and',
  symbol: 'gate',
  source: null,
  pins: [
    {
      name: 'A',
      label: 'a',
      direction: 'input',
      bits: 1,
      net: 'a',
      constant: null,
    },
    {
      name: 'B',
      label: 'b',
      direction: 'input',
      bits: 1,
      net: 'b',
      constant: null,
    },
    {
      name: 'Y',
      label: 'y',
      direction: 'output',
      bits: 1,
      net: 'y',
      constant: null,
    },
  ],
};

describe("a mux's sel pin", () => {
  it('sits on the bottom side, not among the left-side data inputs', () => {
    const pins = logicCellPins(MUX_CELL);
    const sel = pins.find((pin) => pin.name === 'sel');
    expect(sel?.side).toBe('bottom');
    expect(pins.filter((pin) => pin.side === 'left')).toHaveLength(2); // A, B only
  });

  it("is horizontally centred under the mux's own body", () => {
    const pins = logicCellPins(MUX_CELL);
    const sel = pins.find((pin) => pin.name === 'sel')!;
    const left = pins.filter((pin) => pin.side === 'left');
    const right = pins.filter((pin) => pin.side === 'right');
    // The body spans from the left pins' x to the right pins' x.
    const bodyX = left[0].x;
    const bodyRight = right[0].x;
    expect(sel.x).toBeGreaterThan(bodyX);
    expect(sel.x).toBeLessThan(bodyRight);
  });

  it("sits at the shape's own bottom edge, below the data rows but above the reserved stub", () => {
    const pins = logicCellPins(MUX_CELL);
    const sel = pins.find((pin) => pin.name === 'sel')!;
    const height = logicCellHeight(MUX_CELL);
    expect(sel.y).toBe(height - MUX_SEL_STUB);
  });

  it("adds MUX_SEL_STUB to a mux's own height, on top of a non-mux cell with the same row count", () => {
    const muxHeight = logicCellHeight(MUX_CELL);
    const gateHeight = logicCellHeight(GATE_CELL);
    // Both have 2 data-input rows and 1 output row once sel is excluded.
    expect(muxHeight).toBe(gateHeight + MUX_SEL_STUB);
  });
});

describe('a non-mux cell', () => {
  it('is unaffected — no bottom pin, no stub added', () => {
    const pins = logicCellPins(GATE_CELL);
    expect(pins.some((pin) => pin.side === 'bottom')).toBe(false);
  });
});

describe('a cell with a two-line header', () => {
  const INSTANCE_CELL: RtlLogicCell = {
    id: 'u1',
    name: null,
    statement: null,
    label: 'u1',
    detail: 'child_mod',
    type: 'child_mod',
    symbol: 'instance',
    source: null,
    pins: [
      {
        name: 'clk',
        label: 'clk',
        direction: 'input',
        bits: 1,
        net: 'clk',
        constant: null,
      },
    ],
  };

  it("clears its first pin's row further than a single-line header would", () => {
    // The instance's own body prints two lines (label + module type) —
    // its first pin must start below both, not overlap the second one
    // the way a plain single-line `CELL_HEADER` offset would.
    const singleLineCell: RtlLogicCell = {
      ...INSTANCE_CELL,
      symbol: 'gate',
      name: null,
    };
    const pins = logicCellPins(INSTANCE_CELL);
    const singleLinePins = logicCellPins(singleLineCell);
    expect(pins[0].y).toBeGreaterThan(singleLinePins[0].y);
  });

  it("leaves a real pixel gap below the instance's own module-type line, not just a nominally larger number", () => {
    // `RtlSchematicCanvas`'s `PlainNodeBody` prints an instance's module
    // type at a fixed y=39 (10px font); the first pin's own *inside* label
    // (the pin name, drawn at the pin's own y + 4, 8.5px font) is the thing
    // that's actually at risk of touching it. A first attempt at fixing
    // this (`CELL_HEADER_TALL = 46`) still only left the two glyphs'
    // bounding boxes about 1px apart once real font ascent/descent are
    // accounted for — comfortably "greater than" in a naive number
    // comparison, but visually still touching. This pins down an actual
    // minimum gap instead.
    const DETAIL_TEXT_Y = 39;
    const DETAIL_FONT_DESCENT_PX = 3;
    const PIN_LABEL_OFFSET_Y = 4;
    const PIN_LABEL_FONT_ASCENT_PX = 7;
    const MIN_CLEAR_GAP_PX = 6;

    const pins = logicCellPins(INSTANCE_CELL);
    const firstPinLabelTop = pins[0].y + PIN_LABEL_OFFSET_Y - PIN_LABEL_FONT_ASCENT_PX;
    const detailTextBottom = DETAIL_TEXT_Y + DETAIL_FONT_DESCENT_PX;
    expect(firstPinLabelTop - detailTextBottom).toBeGreaterThanOrEqual(MIN_CLEAR_GAP_PX);
  });
});
