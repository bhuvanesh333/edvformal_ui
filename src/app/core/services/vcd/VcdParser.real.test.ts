import { describe, expect, it } from 'vitest';
import REAL_TRACE from './__fixtures__/yosys-smtbmc-trace.vcd?raw';
import { VcdParser } from './VcdParser';
import { VcdQueryEngine } from './VcdQueryEngine';
import { qualifiedSignalPath } from '../../domain/models/vcd';

/**
 * Regression fixture produced by the real toolchain: `yosys-smtbmc` writing a
 * counterexample trace for a failing SVA assertion (Yosys 0.67 + yosys-slang).
 *
 * Hand-written fixtures kept missing what real writers emit — multi-character
 * identifier codes, `integer` and `event` variable types, signals declared
 * before any `$scope`, and single-bit signals written in vector form (`b1 n2`)
 * rather than as bare scalars. This file pins all of it.
 */
const parser = new VcdParser();

describe('VcdParser against a yosys-smtbmc trace', () => {
  const index = parser.parse(REAL_TRACE);

  it('parses without warnings', () => {
    expect(index.warnings).toEqual([]);
  });

  it('reads the ns timescale', () => {
    expect(index.timescale).toBe('1ns');
    expect(index.timescaleFemtoseconds).toBe(1_000_000n);
  });

  it('finds every declared variable', () => {
    expect(index.signals).toHaveLength(10);
  });

  it('keeps signals declared before any $scope at the top level', () => {
    const top = index.signals.filter((signal) => signal.scope === '');
    expect(top.map((signal) => signal.name)).toEqual(['smt_step', 'smt_clock']);
  });

  it('resolves the nested $scope path', () => {
    const paths = index.signals.map(qualifiedSignalPath);

    expect(paths).toContain('counter._witness_.anyinit_driver_value');
    expect(paths).toContain('counter.value');
    expect(paths).toContain('counter.wrapped');
  });

  it('preserves non-wire variable types and widths', () => {
    const step = index.signals.find((signal) => signal.name === 'smt_step')!;
    const clock = index.signals.find((signal) => signal.name === 'smt_clock')!;

    expect(step.type).toBe('integer');
    expect(step.width).toBe(32);
    expect(clock.type).toBe('event');
    expect(clock.width).toBe(1);
  });

  it('handles multi-character identifier codes', () => {
    // n0..n7 and t are two-character codes; a single-char reader would mis-bind.
    const value = index.signals.find((signal) => signal.name === 'value')!;
    const track = index.tracks.find((entry) => entry.signal.id === value.id)!;

    expect(track.values.length).toBeGreaterThan(0);
    expect(track.values[0]).toBe('1111');
  });

  it('accepts a one-bit signal written in vector form', () => {
    // Yosys writes `b1 n2` rather than `1n2` for single-bit wires.
    const clk = index.signals.find((signal) => signal.name === 'clk')!;
    const track = index.tracks.find((entry) => entry.signal.id === clk.id)!;

    expect([...track.times]).toEqual([0n, 5n, 10n, 15n, 20n]);
    expect(track.values).toEqual(['1', '0', '1', '0', '1']);
  });

  it('parses the bare scalar event alongside the vector changes', () => {
    const clock = index.signals.find((signal) => signal.name === 'smt_clock')!;
    const track = index.tracks.find((entry) => entry.signal.id === clock.id)!;

    // `1!` appears at every solver step; identical repeats collapse.
    expect(track.values.every((value) => value === '1')).toBe(true);
    expect([...track.times]).toEqual([0n]);
  });

  it('recovers the trace time span', () => {
    expect(index.minTime).toBe(0n);
    expect(index.maxTime).toBe(20n);
  });

  it('decodes the 32-bit smt_step counter', () => {
    const step = index.signals.find((signal) => signal.name === 'smt_step')!;
    const track = index.tracks.find((entry) => entry.signal.id === step.id)!;

    expect(track.values.map((value) => Number.parseInt(value, 2))).toEqual([0, 1, 2]);
  });
});

describe('VcdQueryEngine against a yosys-smtbmc trace', () => {
  const engine = new VcdQueryEngine(parser.parse(REAL_TRACE));
  const signalNamed = (name: string) => engine.signals.find((signal) => signal.name === name)!;

  it('resolves cursor values across the whole design', () => {
    const clk = signalNamed('clk');
    const value = signalNamed('value');
    const values = engine.valuesAt([clk.id, value.id], 12n);

    expect(values[String(clk.id)]).toBe('1');
    expect(values[String(value.id)]).toBe('0000');
  });

  it('finds clock edges in the real trace', () => {
    const clk = signalNamed('clk');

    expect(engine.findTransition([clk.id], 0n, 1, 'falling')?.time).toBe('5');
    expect(engine.findTransition([clk.id], 5n, 1, 'rising')?.time).toBe('10');
  });

  it('searches the nested witness scope by path', () => {
    const found = engine.search('_witness_');
    expect(found.map((signal) => signal.name)).toEqual(['anyinit_driver_flag', 'anyinit_driver_value']);
  });

  it('returns drawable ranges for every signal at once', () => {
    const ids = engine.signals.map((signal) => signal.id);
    const result = engine.range(ids, 0n, 20n, 800);

    expect(Object.keys(result)).toHaveLength(10);
    expect(result[String(signalNamed('clk').id)].length).toBe(5);
  });
});
