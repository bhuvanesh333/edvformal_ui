import { describe, expect, it } from 'vitest';
import type { YosysNetlist } from '../../domain/models/netlist';
import { allNetClasses, netClassesForSignals, netNamesByClass } from './netClasses';

describe('netClassesForSignals', () => {
  const netlist: YosysNetlist = {
    modules: {
      sync_fifo: {
        ports: { clk: { direction: 'input', bits: [2] } },
        cells: {},
        netnames: {
          wr_valid: { bits: [13] },
          rptr: { bits: [22, 23, 24, 25] },
          $1y: { bits: [99] },
        },
      },
    },
  };

  it('maps a port to its net class', () => {
    expect(netClassesForSignals(netlist, ['clk'])).toEqual(['net_2']);
  });

  it('maps an internal wire (not a port) to its net class', () => {
    expect(netClassesForSignals(netlist, ['wr_valid'])).toEqual(['net_13']);
  });

  it('joins a multi-bit internal wire into one comma-separated class', () => {
    expect(netClassesForSignals(netlist, ['rptr'])).toEqual(['net_22,23,24,25']);
  });

  it('skips a name with no matching port or netname', () => {
    expect(netClassesForSignals(netlist, ['nonexistent'])).toEqual([]);
  });
});

describe('allNetClasses', () => {
  it('includes every port and every netname, including auto-generated ($-prefixed) ones', () => {
    const netlist: YosysNetlist = {
      modules: {
        sync_fifo: {
          ports: { clk: { direction: 'input', bits: [2] } },
          cells: {},
          netnames: {
            wr_valid: { bits: [13] },
            rptr: { bits: [22, 23, 24, 25] },
            $1y: { bits: [99] },
          },
        },
      },
    };

    expect([...allNetClasses(netlist)].sort()).toEqual(
      ['net_2', 'net_13', 'net_22,23,24,25', 'net_99'].sort(),
    );
  });

  it('returns an empty list for a module with no ports or netnames', () => {
    const netlist: YosysNetlist = {
      modules: { empty: { ports: {}, cells: {} } },
    };
    expect(allNetClasses(netlist)).toEqual([]);
  });
});

describe('netNamesByClass', () => {
  const netlist: YosysNetlist = {
    modules: {
      sync_fifo: {
        ports: { clk: { direction: 'input', bits: [2] } },
        cells: {},
        netnames: {
          wr_valid: { bits: [13] },
          rptr: { bits: [22, 23, 24, 25] },
          $1y: { bits: [99] },
        },
      },
    },
  };

  it('maps a port class back to its name', () => {
    expect(netNamesByClass(netlist).get('net_2')).toBe('clk');
  });

  it('maps an internal wire class back to its name', () => {
    expect(netNamesByClass(netlist).get('net_13')).toBe('wr_valid');
  });

  it('excludes auto-generated ($-prefixed) netnames — genuinely unnamed wires', () => {
    expect(netNamesByClass(netlist).has('net_99')).toBe(false);
  });

  it('has no entry for a class with no real name at all', () => {
    expect(netNamesByClass(netlist).get('net_999')).toBeUndefined();
  });
});
