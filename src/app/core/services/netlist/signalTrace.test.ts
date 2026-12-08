import { describe, expect, it } from 'vitest';
import type { YosysNetlist } from '../../domain/models/netlist';
import { buildPinTransitions, isSequentialCellType, traceSignal } from './signalTrace';

describe('isSequentialCellType', () => {
  it('classifies known register/latch/memory cell types as sequential', () => {
    expect(isSequentialCellType('$dff')).toBe(true);
    expect(isSequentialCellType('$aldff')).toBe(true);
    expect(isSequentialCellType('$adffe')).toBe(true);
    expect(isSequentialCellType('$dlatch')).toBe(true);
    expect(isSequentialCellType('$memrd_v2')).toBe(true);
  });

  it('classifies combinational cell types and submodule instances as not sequential', () => {
    expect(isSequentialCellType('$and')).toBe(false);
    expect(isSequentialCellType('$mux')).toBe(false);
    expect(isSequentialCellType('$add')).toBe(false);
    expect(isSequentialCellType('sync_fifo_datapath')).toBe(false);
  });
});

// A tiny fifo-shaped netlist: wr_en -> (and with !full) -> wr_valid -> mux
// selecting wptr's next value -> $aldff register -> wptr (fed back into the
// same mux). Mirrors the real sync_fifo cone this feature was built against.
const netlist: YosysNetlist = {
  modules: {
    sync_fifo: {
      ports: {
        wr_en: { direction: 'input', bits: [4] },
        clk: { direction: 'input', bits: [2] },
      },
      cells: {
        and_gate: {
          type: '$and',
          port_directions: { A: 'input', B: 'input', Y: 'output' },
          connections: { A: [4], B: [12], Y: [13] },
        },
        mux: {
          type: '$mux',
          port_directions: { A: 'input', B: 'input', S: 'input', Y: 'output' },
          connections: { A: [14], B: [18], S: [13], Y: [32] },
        },
        wptr_reg: {
          type: '$aldff',
          port_directions: {
            CLK: 'input',
            ALOAD: 'input',
            AD: 'input',
            D: 'input',
            Q: 'output',
          },
          connections: { CLK: [2], ALOAD: [3], AD: [0], D: [32], Q: [14] },
        },
      },
      netnames: {
        wr_valid: { bits: [13] },
        wptr: { bits: [14] },
      },
    },
  },
};

describe('buildPinTransitions', () => {
  it('produces one transition per input×output pair, per cell', () => {
    const transitions = buildPinTransitions(netlist);
    // and_gate: 2 inputs (A,B) x 1 output (Y) = 2
    // mux: 3 inputs (A,B,S) x 1 output (Y) = 3
    // wptr_reg: 4 inputs (CLK,ALOAD,AD,D) x 1 output (Q) = 4
    expect(transitions).toHaveLength(9);
  });

  it('flags a register cell as sequential and a gate as combinational', () => {
    const transitions = buildPinTransitions(netlist);
    expect(transitions.find((t) => t.cellName === 'and_gate')?.sequential).toBe(false);
    expect(transitions.find((t) => t.cellName === 'wptr_reg')?.sequential).toBe(true);
  });
});

describe('traceSignal', () => {
  const transitions = buildPinTransitions(netlist);

  it('includes the start net itself as "same" (distance 0)', () => {
    const { same } = traceSignal('net_4', transitions);
    expect(same.has('net_4')).toBe(true);
  });

  it('reaches wr_valid combinationally from wr_en, through the AND gate', () => {
    const { same, sequential } = traceSignal('net_4', transitions);
    expect(same.has('net_13')).toBe(true); // wr_valid
    expect(sequential.has('net_13')).toBe(false);
  });

  it('reaches the mux output combinationally too (still same cycle)', () => {
    const { same } = traceSignal('net_4', transitions);
    expect(same.has('net_32')).toBe(true); // mux Y -> register D
  });

  it('reaches the register output only by crossing the sequential boundary', () => {
    const { same, sequential } = traceSignal('net_4', transitions);
    expect(sequential.has('net_14')).toBe(true); // wptr (register Q)
    expect(same.has('net_14')).toBe(false);
  });

  it('does not loop forever on the feedback cycle (wptr -> mux -> register -> wptr)', () => {
    const result = traceSignal('net_14', transitions);
    expect(result.same.has('net_14')).toBe(true);
    // Forward from wptr (net_14, the mux's "hold" input): the mux is
    // combinational, so its output genuinely is same-cycle-dependent on
    // net_14, regardless of which input it arrived through.
    expect(result.same.has('net_32')).toBe(true);
    // Backward from wptr (net_14, the register's own Q): its CLK/ALOAD/D
    // inputs are only reachable by crossing the register — one cycle
    // earlier, not the same signal.
    expect(result.sequential.has('net_2')).toBe(true); // clk
  });
});
