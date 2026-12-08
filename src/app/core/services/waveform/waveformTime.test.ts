import { describe, expect, it } from 'vitest';
import {
  boundViewport,
  ceilToStep,
  clampBigInt,
  formatFrequency,
  formatSimulationTime,
  niceTimeStep,
  parseSimulationTime,
} from './waveformTime';

describe('formatSimulationTime', () => {
  it('scales ticks by the timescale magnitude', () => {
    expect(formatSimulationTime(1200n, '1ns')).toBe('1200 ns');
    expect(formatSimulationTime(50n, '10ps')).toBe('500 ps');
  });

  it('falls back to raw ticks for an unparseable timescale', () => {
    expect(formatSimulationTime(5n, 'weird')).toBe('5 weird');
  });
});

describe('parseSimulationTime', () => {
  it('reads bare digits in the file timescale', () => {
    expect(parseSimulationTime('120', '1ns')).toEqual({
      ticks: 120n,
      rounded: false,
    });
  });

  it('converts an explicit unit into ticks', () => {
    expect(parseSimulationTime('1us', '1ns')).toEqual({
      ticks: 1000n,
      rounded: false,
    });
    expect(parseSimulationTime('1ns', '1ps')).toEqual({
      ticks: 1000n,
      rounded: false,
    });
  });

  it('accepts a fractional value', () => {
    expect(parseSimulationTime('1.5us', '1ns')).toEqual({
      ticks: 1500n,
      rounded: false,
    });
  });

  it('reports rounding when the value is not on a tick boundary', () => {
    const parsed = parseSimulationTime('1.5ns', '1ns');
    expect(parsed?.rounded).toBe(true);
    // Rounds to nearest rather than truncating.
    expect(parsed?.ticks).toBe(2n);
  });

  it('keeps full precision on a large femtosecond value', () => {
    const parsed = parseSimulationTime('9007199254740993fs', '1fs');
    // Beyond 2^53: a float would have lost the last digit.
    expect(parsed?.ticks).toBe(9_007_199_254_740_993n);
  });

  it('rejects nonsense', () => {
    expect(parseSimulationTime('abc', '1ns')).toBeNull();
    expect(parseSimulationTime('10', 'nope')).toBeNull();
  });
});

describe('niceTimeStep', () => {
  it('snaps to 1/2/5/10 times a power of ten', () => {
    for (const [duration, target] of [
      [1000n, 10],
      [3333n, 10],
      [77n, 5],
      [1_000_000n, 8],
    ] as const) {
      const step = niceTimeStep(duration, target);
      const digits = step.toString();
      expect(/^[125]0*$/.test(digits)).toBe(true);
    }
  });

  it('gives at least one tick for a tiny span', () => {
    expect(niceTimeStep(1n, 100)).toBeGreaterThanOrEqual(1n);
  });

  it('produces roughly the requested number of gridlines', () => {
    const step = niceTimeStep(1000n, 10);
    const lines = 1000n / step;
    expect(lines).toBeGreaterThanOrEqual(4n);
    expect(lines).toBeLessThanOrEqual(20n);
  });
});

describe('ceilToStep', () => {
  it('rounds up to the next multiple', () => {
    expect(ceilToStep(0n, 10n)).toBe(0n);
    expect(ceilToStep(1n, 10n)).toBe(10n);
    expect(ceilToStep(10n, 10n)).toBe(10n);
    expect(ceilToStep(11n, 10n)).toBe(20n);
  });

  it('is a no-op for a non-positive step', () => {
    expect(ceilToStep(7n, 0n)).toBe(7n);
  });
});

describe('formatFrequency', () => {
  it('reports MHz for a nanosecond-scale period', () => {
    // 10 ticks at 1ns = 10ns period = 100 MHz
    expect(formatFrequency(10n, '1ns')).toBe('100.000 MHz');
  });

  it('reports GHz for a nanosecond-scale period', () => {
    // 1_000_000 ticks at 1fs = 1ns period = 1 GHz.
    expect(formatFrequency(1_000_000n, '1fs')).toBe('1.000 GHz');
  });

  it('stays in GHz above a terahertz rather than inventing a unit', () => {
    // 1000 ticks at 1fs = 1ps period = 1 THz; GHz is the largest unit used.
    expect(formatFrequency(1000n, '1fs')).toBe('1000.000 GHz');
  });

  it('reports kHz and Hz for slow periods', () => {
    expect(formatFrequency(1_000_000n, '1ns')).toBe('1.000 kHz');
    expect(formatFrequency(1_000_000_000n, '1ns')).toBe('1.000 Hz');
  });

  it('returns a dash for a zero or negative delta', () => {
    expect(formatFrequency(0n, '1ns')).toBe('—');
    expect(formatFrequency(-5n, '1ns')).toBe('—');
  });

  it('returns a dash for an unparseable timescale', () => {
    expect(formatFrequency(10n, 'weird')).toBe('—');
  });
});

describe('clampBigInt', () => {
  it('clamps to the bounds', () => {
    expect(clampBigInt(5n, 0n, 10n)).toBe(5n);
    expect(clampBigInt(-1n, 0n, 10n)).toBe(0n);
    expect(clampBigInt(99n, 0n, 10n)).toBe(10n);
  });
});

describe('boundViewport', () => {
  it('leaves an in-range viewport alone', () => {
    expect(boundViewport(100n, 200n, 0n, 1000n)).toEqual({
      start: 100n,
      end: 200n,
    });
  });

  it('slides a viewport that starts before the session, preserving span', () => {
    expect(boundViewport(-50n, 50n, 0n, 1000n)).toEqual({
      start: 0n,
      end: 100n,
    });
  });

  it('slides a viewport that ends past the session, preserving span', () => {
    expect(boundViewport(950n, 1100n, 0n, 1000n)).toEqual({
      start: 850n,
      end: 1000n,
    });
  });

  it('clamps a span wider than the session to the session', () => {
    expect(boundViewport(0n, 5000n, 0n, 1000n)).toEqual({
      start: 0n,
      end: 1000n,
    });
  });

  it('never collapses to a zero-width viewport', () => {
    const bounded = boundViewport(500n, 500n, 0n, 1000n);
    expect(bounded.end).toBeGreaterThan(bounded.start);
  });
});
