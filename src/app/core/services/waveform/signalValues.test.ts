import { describe, expect, it } from 'vitest';
import type { VcdSignal } from '../../domain/models/vcd';
import {
  bitRangeSuffix,
  bitTransitions,
  busBaseName,
  busBitNumbers,
  formatSignalValue,
  formatWaveformBusValue,
  hasUnknownBits,
  normalizeSearchValue,
  normalizedVector,
  vectorBitValue,
} from './signalValues';

const signal = (name: string, width: number): VcdSignal => ({
  id: 0,
  name,
  scope: 'top',
  width,
  type: 'wire',
});

describe('busBitNumbers', () => {
  it('reads a descending declared range', () => {
    expect(busBitNumbers(signal('data[7:0]', 8))).toEqual([7, 6, 5, 4, 3, 2, 1, 0]);
  });

  it('reads an ascending declared range', () => {
    expect(busBitNumbers(signal('data[0:3]', 4))).toEqual([0, 1, 2, 3]);
  });

  it('falls back to width-1..0 without a declared range', () => {
    expect(busBitNumbers(signal('count', 3))).toEqual([2, 1, 0]);
  });

  it('handles a non-zero-based range', () => {
    expect(busBitNumbers(signal('sel[5:2]', 4))).toEqual([5, 4, 3, 2]);
  });
});

describe('busBaseName / bitRangeSuffix', () => {
  it('splits a declared range off the name', () => {
    expect(busBaseName('data[7:0]')).toBe('data');
    expect(bitRangeSuffix(signal('data[7:0]', 8))).toBe('[7:0]');
  });

  it('synthesises a range when the name carries none', () => {
    expect(bitRangeSuffix(signal('count', 4))).toBe('[3:0]');
  });

  it('returns no suffix for a scalar', () => {
    expect(bitRangeSuffix(signal('clk', 1))).toBe('');
  });
});

describe('normalizedVector', () => {
  it('left-pads with zeros, as VCD omits them', () => {
    expect(normalizedVector('11', 4)).toBe('0011');
  });

  it('expands a single unknown level across the width', () => {
    expect(normalizedVector('x', 4)).toBe('xxxx');
    expect(normalizedVector('z', 3)).toBe('zzz');
  });

  it('extends a leading unknown through the padding', () => {
    expect(normalizedVector('x1', 4)).toBe('xxx1');
  });

  it('truncates an over-wide value', () => {
    expect(normalizedVector('11110000', 4)).toBe('0000');
  });
});

describe('vectorBitValue', () => {
  it('indexes msb-first', () => {
    expect(vectorBitValue('1000', 4, 0)).toBe('1');
    expect(vectorBitValue('1000', 4, 3)).toBe('0');
  });

  it('returns x out of range', () => {
    expect(vectorBitValue('10', 2, 9)).toBe('x');
  });
});

describe('bitTransitions', () => {
  it('projects a vector onto one bit', () => {
    const changes: Array<[string, string]> = [
      ['0', '0000'],
      ['10', '0001'],
      ['20', '0011'],
    ];
    // Bit index 3 is the lsb: 0 → 1 at t=10, unchanged at t=20.
    expect(bitTransitions(changes, 4, 3)).toEqual([
      ['0', '0'],
      ['10', '1'],
    ]);
  });

  it('collapses runs where the bit does not change', () => {
    const changes: Array<[string, string]> = [
      ['0', '0000'],
      ['10', '0001'],
      ['20', '0010'],
      ['30', '0011'],
    ];
    // The msb never changes, so one segment covers the whole span.
    expect(bitTransitions(changes, 4, 0)).toEqual([['0', '0']]);
  });

  it('returns nothing for no changes', () => {
    expect(bitTransitions([], 4, 0)).toEqual([]);
  });
});

describe('formatSignalValue', () => {
  it('formats hex with a width-aligned pad', () => {
    expect(formatSignalValue('11111111', 'hex')).toBe('0xFF');
    expect(formatSignalValue('00001010', 'hex')).toBe('0x0A');
  });

  it('formats decimal', () => {
    expect(formatSignalValue('1010', 'decimal')).toBe('10');
  });

  it('returns binary unchanged', () => {
    expect(formatSignalValue('1010', 'binary')).toBe('1010');
  });

  it('formats printable ASCII and dots the rest', () => {
    // 0x41 'A', 0x00 unprintable
    expect(formatSignalValue('0100000100000000', 'ascii')).toBe("'A.'");
  });

  it('passes an unknown value through untouched', () => {
    expect(formatSignalValue('xxxx', 'hex')).toBe('xxxx');
    expect(formatSignalValue('10x1', 'decimal')).toBe('10x1');
  });

  it('handles very wide values without precision loss', () => {
    const wide = '1'.repeat(96);
    expect(formatSignalValue(wide, 'decimal')).toBe((2n ** 96n - 1n).toString());
  });
});

describe('formatWaveformBusValue', () => {
  it('uses Verilog-style prefixes', () => {
    expect(formatWaveformBusValue('11111111', 'hex')).toBe("h'FF");
    expect(formatWaveformBusValue('1010', 'binary')).toBe("b'1010");
    expect(formatWaveformBusValue('1010', 'decimal')).toBe("d'10");
  });

  it('leaves ascii unprefixed', () => {
    expect(formatWaveformBusValue('01000001', 'ascii')).toBe("'A'");
  });
});

describe('normalizeSearchValue', () => {
  it('accepts binary, hex and 0b forms', () => {
    expect(normalizeSearchValue('1010', 4)).toBe('1010');
    expect(normalizeSearchValue('0xA', 4)).toBe('1010');
    expect(normalizeSearchValue('0b1010', 4)).toBe('1010');
  });

  it('reads an all-0/1 string as binary, not decimal', () => {
    // Deliberate precedence: in a waveform viewer "10" means two bits, not ten.
    expect(normalizeSearchValue('10', 4)).toBe('0010');
  });

  it('reads an unambiguous decimal as decimal', () => {
    expect(normalizeSearchValue('12', 4)).toBe('1100');
    expect(normalizeSearchValue('9', 4)).toBe('1001');
  });

  it('ignores readability underscores', () => {
    expect(normalizeSearchValue('1010_1010', 8)).toBe('10101010');
  });

  it('passes a lone unknown level through', () => {
    expect(normalizeSearchValue('x', 4)).toBe('x');
    expect(normalizeSearchValue('z', 4)).toBe('z');
  });

  it('rejects a value wider than the signal', () => {
    expect(normalizeSearchValue('111', 2)).toBeNull();
  });

  it('rejects nonsense', () => {
    expect(normalizeSearchValue('hello', 8)).toBeNull();
    expect(normalizeSearchValue('', 8)).toBeNull();
  });
});

describe('hasUnknownBits', () => {
  it('detects any non-binary bit', () => {
    expect(hasUnknownBits('0011')).toBe(false);
    expect(hasUnknownBits('00x1')).toBe(true);
    expect(hasUnknownBits('z')).toBe(true);
  });
});
