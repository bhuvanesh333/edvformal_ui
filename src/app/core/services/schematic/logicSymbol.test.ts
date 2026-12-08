import { describe, expect, it } from 'vitest';
import type { RtlLogic } from '../../domain/models/schematic';
import { buildLogicSymbol } from './logicSymbol';

describe('buildLogicSymbol', () => {
  const logic: RtlLogic = {
    module: 'sync_fifo',
    ports: [
      { id: 'port:clk', name: 'clk', direction: 'input', bits: 1 },
      { id: 'port:din', name: 'din', direction: 'input', bits: 2 },
      { id: 'port:dout', name: 'dout', direction: 'output', bits: 2 },
      { id: 'port:full', name: 'full', direction: 'output', bits: 1 },
    ],
    cells: [],
    connections: [],
    warnings: [],
  };

  it('names the symbol after the module', () => {
    expect(buildLogicSymbol(logic).name).toBe('sync_fifo');
  });

  it('puts input ports on the left and output ports on the right', () => {
    const symbol = buildLogicSymbol(logic);
    expect(symbol.inputCount).toBe(2);
    expect(symbol.outputCount).toBe(2);
    const sides = Object.fromEntries(symbol.pins.map((pin) => [pin.name, pin.side]));
    expect(sides).toEqual({
      clk: 'left',
      din: 'left',
      dout: 'right',
      full: 'right',
    });
  });

  it("carries each port's bit width through for bus-width labels", () => {
    const symbol = buildLogicSymbol(logic);
    const din = symbol.pins.find((pin) => pin.name === 'din');
    expect(din?.bits).toBe(2);
  });

  it('reports zero instances — a logic view has no sub-instance drill-down of its own', () => {
    expect(buildLogicSymbol(logic).instanceCount).toBe(0);
  });
});
