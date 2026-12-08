import { describe, expect, it } from 'vitest';
import type { YosysNetlist } from '../../domain/models/netlist';
import { friendlyCellLabels } from './friendlyCellLabels';

describe('friendlyCellLabels', () => {
  it('maps a cell to the named net its output bits belong to', () => {
    const netlist: YosysNetlist = {
      modules: {
        sync_fifo: {
          ports: {},
          cells: {
            $driver$wptr: {
              type: '$aldff',
              port_directions: {
                AD: 'input',
                CLK: 'input',
                D: 'input',
                Q: 'output',
              },
              connections: {
                AD: ['0', '0'],
                CLK: [2],
                D: [44, 45],
                Q: [14, 15],
              },
            },
          },
          netnames: {
            wptr: { bits: [14, 15] },
            $0y: { bits: [44, 45] },
          },
        },
      },
    };

    expect(friendlyCellLabels(netlist).get('$driver$wptr')).toBe('wptr');
  });

  it('ignores auto-generated ($-prefixed) net names and cells with no matching net', () => {
    const netlist: YosysNetlist = {
      modules: {
        top: {
          ports: {},
          cells: {
            adder: {
              type: '$add',
              port_directions: { A: 'input', B: 'input', Y: 'output' },
              connections: { A: [1], B: [2], Y: [3] },
            },
          },
          netnames: { $3y: { bits: [3] } },
        },
      },
    };

    expect(friendlyCellLabels(netlist).size).toBe(0);
  });
});
