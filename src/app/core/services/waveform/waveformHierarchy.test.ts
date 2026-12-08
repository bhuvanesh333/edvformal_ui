import { describe, expect, it } from 'vitest';
import type { VcdSignal } from '@core/domain/models';
import { selectSignalIdsByName } from './waveformHierarchy';

const signal = (id: number, name: string, scope = 'top'): VcdSignal => ({
  id,
  name,
  scope,
  width: 1,
  type: 'wire',
});

describe('selectSignalIdsByName', () => {
  const signals: readonly VcdSignal[] = [
    signal(1, 'clk'),
    signal(2, 'rst_n'),
    signal(3, 'en'),
    signal(4, 'out1'),
    signal(5, 'in3'),
  ];

  it('orders matches by the requested name order, not hierarchy order', () => {
    expect(selectSignalIdsByName(signals, ['en', 'clk'])).toEqual([3, 1]);
  });

  it('matches case-insensitively', () => {
    expect(selectSignalIdsByName(signals, ['CLK'])).toEqual([1]);
  });

  it('ignores names with no matching signal', () => {
    expect(selectSignalIdsByName(signals, ['chip_top', 'en', 'nonexistent'])).toEqual([3]);
  });

  it('keeps only the first match when a name is declared in more than one scope', () => {
    const withDuplicateName: readonly VcdSignal[] = [signal(1, 'en', 'top'), signal(2, 'en', 'top.sub')];
    expect(selectSignalIdsByName(withDuplicateName, ['en'])).toEqual([1]);
  });

  it('does not repeat an id when the same name is requested twice', () => {
    expect(selectSignalIdsByName(signals, ['clk', 'clk'])).toEqual([1]);
  });

  it('returns nothing for an empty name list', () => {
    expect(selectSignalIdsByName(signals, [])).toEqual([]);
  });
});
