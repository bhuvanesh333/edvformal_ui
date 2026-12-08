import { describe, expect, it } from 'vitest';
import { VcdParser } from './VcdParser';
import { VcdQueryEngine, toBits } from './VcdQueryEngine';

const parser = new VcdParser();
const engineFor = (vcd: string) => new VcdQueryEngine(parser.parse(vcd));

/** clk toggles every 5 ticks to #100; data counts 0..3; flag pulses once. */
const CLOCKED_VCD = (() => {
  const lines = [
    '$timescale 1ps $end',
    '$scope module top $end',
    '$var wire 1 ! clk $end',
    '$var wire 2 " data [1:0] $end',
    '$var wire 1 # flag $end',
    '$upscope $end',
    '$enddefinitions $end',
    '#0',
    '0!',
    'b00 "',
    '0#',
  ];
  for (let time = 5, level = 1; time <= 100; time += 5, level ^= 1) {
    lines.push(`#${time}`, `${level}!`);
    if (time === 20) lines.push('b01 "');
    if (time === 40) lines.push('b10 "');
    if (time === 60) lines.push('b11 "', '1#');
    if (time === 70) lines.push('0#');
  }
  return lines.join('\n');
})();

describe('VcdQueryEngine range decimation', () => {
  const engine = engineFor(CLOCKED_VCD);
  const clk = engine.signals.find((s) => s.name === 'clk')!;

  it('returns every change when the pixel budget is generous', () => {
    const result = engine.range([clk.id], 0n, 100n, 4000);
    expect(result[String(clk.id)].length).toBe(21);
  });

  it('decimates to roughly the pixel budget when it is tight', () => {
    const result = engine.range([clk.id], 0n, 100n, 5);
    const changes = result[String(clk.id)];

    expect(changes.length).toBeLessThan(21);
    expect(changes.length).toBeGreaterThan(0);
  });

  it('keeps the change crossing the left edge so the segment is drawn', () => {
    const result = engine.range([clk.id], 32n, 60n, 200);
    const first = result[String(clk.id)][0];

    // 30 is the last change at or before 32; drawing must start there.
    expect(BigInt(first[0])).toBeLessThanOrEqual(32n);
  });

  it('extends past the right edge so the last segment ends correctly', () => {
    const result = engine.range([clk.id], 0n, 42n, 200);
    const last = result[String(clk.id)].at(-1)!;

    expect(BigInt(last[0])).toBeGreaterThanOrEqual(42n);
  });

  it('never decimates away an unknown value', () => {
    const glitchy = engineFor(`$var wire 4 ! bus [3:0] $end
$enddefinitions $end
#0
b0000 !
#1
b0001 !
#2
bxxxx !
#3
b0010 !
#1000
b0011 !
`);
    const bus = glitchy.signals[0];
    // One pixel for the whole span: only the bucket-first change would survive
    // decimation, but the x must be preserved regardless.
    const changes = glitchy.range([bus.id], 0n, 1000n, 1);

    expect(changes[String(bus.id)].some(([, value]) => value.includes('x'))).toBe(true);
  });

  it('returns an empty array for a signal with no changes', () => {
    const empty = engineFor('$var wire 1 ! a $end\n$enddefinitions $end\n');
    expect(empty.range([0], 0n, 10n, 100)).toEqual({ '0': [] });
  });

  it('handles a zero-width viewport without dividing by zero', () => {
    expect(() => engine.range([clk.id], 50n, 50n, 100)).not.toThrow();
  });
});

describe('VcdQueryEngine trace', () => {
  it('returns undecimated changes regardless of density', () => {
    const engine = engineFor(CLOCKED_VCD);
    const clk = engine.signals.find((s) => s.name === 'clk')!;

    const traced = engine.trace([clk.id], 0n, 100n);
    expect(traced[String(clk.id)].length).toBe(21);
  });
});

describe('VcdQueryEngine valuesAt', () => {
  const engine = engineFor(CLOCKED_VCD);
  const [clk, data, flag] = ['clk', 'data[1:0]', 'flag'].map(
    (name) => engine.signals.find((s) => s.name === name)!,
  );

  it('resolves the value in effect between changes', () => {
    const values = engine.valuesAt([clk.id, data.id, flag.id], 45n);

    expect(values[String(clk.id)]).toBe('1');
    expect(values[String(data.id)]).toBe('10');
    expect(values[String(flag.id)]).toBe('0');
  });

  it('resolves exactly on a change boundary to the new value', () => {
    expect(engine.valuesAt([data.id], 60n)[String(data.id)]).toBe('11');
  });

  it('returns x before the first change', () => {
    const late = engineFor(`$var wire 1 ! a $end
$enddefinitions $end
#100
1!
`);
    expect(late.valuesAt([0], 50n)['0']).toBe('x');
  });
});

describe('VcdQueryEngine findTransition', () => {
  const engine = engineFor(CLOCKED_VCD);
  const clk = engine.signals.find((s) => s.name === 'clk')!;
  const data = engine.signals.find((s) => s.name === 'data[1:0]')!;

  it('finds the next transition strictly after the cursor', () => {
    const found = engine.findTransition([clk.id], 32n, 1, 'transition');
    expect(found?.time).toBe('35');
  });

  it('does not return the change already in effect', () => {
    const found = engine.findTransition([clk.id], 35n, 1, 'transition');
    expect(found?.time).toBe('40');
  });

  it('finds the previous transition strictly before the cursor', () => {
    const found = engine.findTransition([clk.id], 35n, -1, 'transition');
    expect(found?.time).toBe('30');
  });

  it('finds rising edges only', () => {
    const found = engine.findTransition([clk.id], 0n, 1, 'rising');
    expect(found?.time).toBe('5');
    expect(found?.value).toBe('1');
  });

  it('finds falling edges only', () => {
    const found = engine.findTransition([clk.id], 0n, 1, 'falling');
    expect(found?.time).toBe('10');
    expect(found?.value).toBe('0');
  });

  it('finds a matching binary value', () => {
    const found = engine.findTransition([data.id], 0n, 1, 'value', '10');
    expect(found?.time).toBe('40');
  });

  it('accepts a decimal literal for a value search', () => {
    const found = engine.findTransition([data.id], 0n, 1, 'value', '3');
    expect(found?.time).toBe('60');
  });

  it('accepts a hex literal for a value search', () => {
    const found = engine.findTransition([data.id], 0n, 1, 'value', '0x2');
    expect(found?.time).toBe('40');
  });

  it('returns the closest match across several signals', () => {
    const flag = engine.signals.find((s) => s.name === 'flag')!;
    // clk changes at 65, flag at 70; searching both from 62 must give clk.
    const found = engine.findTransition([flag.id, clk.id], 62n, 1, 'transition');
    expect(found?.signalId).toBe(clk.id);
    expect(found?.time).toBe('65');
  });

  it('returns null when nothing matches', () => {
    expect(engine.findTransition([clk.id], 100n, 1, 'transition')).toBeNull();
    expect(engine.findTransition([data.id], 0n, 1, 'value', 'ff')).toBeNull();
  });
});

describe('VcdQueryEngine compare', () => {
  const left = engineFor(`$var wire 4 ! a [3:0] $end
$enddefinitions $end
#0
b0000 !
#10
b0011 !
#20
b0101 !
#30
b0000 !
`);
  const right = engineFor(`$var wire 4 ! b [3:0] $end
$enddefinitions $end
#0
b0000 !
#10
b0011 !
#20
b0110 !
#30
b0000 !
`);

  const compare = (
    operation: 'equal' | 'not-equal' | 'xor' = 'equal',
    policy: 'strict' | 'wildcard' | 'propagate' = 'strict',
    offset = 0,
    mask?: string,
  ) =>
    left.compare(
      { engine: left, signalId: 0 },
      { engine: right, signalId: 0 },
      0n,
      40n,
      operation,
      policy,
      offset,
      mask,
    );

  it('reports the interval where the traces differ', () => {
    const { summary } = compare();

    // They diverge only across [20, 30).
    expect(summary.mismatchTicks).toBe('10');
    expect(summary.mismatchIntervals).toBe(1);
    expect(summary.firstMismatch).toBe('20');
    expect(summary.lastMismatch).toBe('20');
  });

  it('counts compared ticks across the whole window', () => {
    expect(compare().summary.comparedTicks).toBe('41');
  });

  it('attributes mismatches to the differing bits', () => {
    const { summary } = compare();
    // 0101 vs 0110 differ in bits 1 and 2 (msb-first indexing).
    expect(summary.perBitMismatchTicks).toEqual(['0', '0', '10', '10']);
  });

  it('produces a mismatch waveform the viewer can draw', () => {
    const { transitions } = compare();
    expect(transitions[0]).toEqual(['0', '0']);
    expect(transitions.some(([time, value]) => time === '20' && value === '1')).toBe(true);
    expect(transitions.some(([time, value]) => time === '30' && value === '0')).toBe(true);
  });

  it('inverts the verdict for not-equal', () => {
    const equalTicks = BigInt(compare().summary.comparedTicks) - 10n;
    expect(compare('not-equal').summary.mismatchTicks).toBe(equalTicks.toString());
  });

  it('emits per-bit xor values for the xor operation', () => {
    const { transitions } = compare('xor');
    const atMismatch = transitions.find(([time]) => time === '20');
    expect(atMismatch?.[1]).toBe('0011');
  });

  it('excludes masked-out bits from the verdict', () => {
    // 0101 vs 0110 differ at msb-first bits 2 and 3, so mask those off.
    expect(compare('equal', 'strict', 0, '1100').summary.mismatchTicks).toBe('0');
  });

  it('still reports a mismatch when the mask leaves a differing bit enabled', () => {
    // Bit 3 differs and stays enabled here.
    expect(BigInt(compare('equal', 'strict', 0, '1101').summary.mismatchTicks)).toBeGreaterThan(0n);
  });

  it('shifts the reference trace by the offset', () => {
    // Left's pattern arrives 10 ticks later here, so the reference lags.
    const late = engineFor(`$var wire 4 ! b [3:0] $end
$enddefinitions $end
#20
b0011 !
#30
b0101 !
`);
    const compareWithOffset = (offset: number) =>
      left.compare(
        { engine: left, signalId: 0 },
        { engine: late, signalId: 0 },
        10n,
        20n,
        'equal',
        'strict',
        offset,
      );

    // Sampling the lagging reference 10 ticks later aligns the two traces.
    expect(compareWithOffset(-10).summary.mismatchTicks).toBe('0');
    // Without the shift they disagree.
    expect(BigInt(compareWithOffset(0).summary.mismatchTicks)).toBeGreaterThan(0n);
  });

  it('treats unknown bits as matching under the wildcard policy', () => {
    const unknown = engineFor(`$var wire 4 ! b [3:0] $end
$enddefinitions $end
#0
b0000 !
#10
bxx11 !
#20
b0101 !
#30
b0000 !
`);
    const strict = left.compare(
      { engine: left, signalId: 0 },
      { engine: unknown, signalId: 0 },
      10n,
      20n,
      'equal',
      'strict',
      0,
    );
    const wildcard = left.compare(
      { engine: left, signalId: 0 },
      { engine: unknown, signalId: 0 },
      10n,
      20n,
      'equal',
      'wildcard',
      0,
    );

    expect(BigInt(strict.summary.mismatchTicks)).toBeGreaterThan(0n);
    expect(wildcard.summary.mismatchTicks).toBe('0');
    expect(BigInt(wildcard.summary.unknownTicks)).toBeGreaterThan(0n);
  });

  it('marks the sample unknown under the propagate policy', () => {
    const unknown = engineFor(`$var wire 4 ! b [3:0] $end
$enddefinitions $end
#0
bxxxx !
`);
    const { transitions } = left.compare(
      { engine: left, signalId: 0 },
      { engine: unknown, signalId: 0 },
      0n,
      10n,
      'equal',
      'propagate',
      0,
    );
    expect(transitions[0][1]).toBe('x');
  });

  it('returns an empty result for a missing signal', () => {
    const { transitions, summary } = left.compare(
      { engine: left, signalId: 999 },
      { engine: right, signalId: 0 },
      0n,
      10n,
      'equal',
      'strict',
      0,
    );
    expect(transitions).toEqual([]);
    expect(summary.comparedTicks).toBe('0');
  });
});

describe('VcdQueryEngine search', () => {
  const engine = engineFor(CLOCKED_VCD);

  it('matches on the qualified path, case-insensitively', () => {
    expect(engine.search('TOP.DA').map((s) => s.name)).toEqual(['data[1:0]']);
  });

  it('returns everything for an empty query, up to the limit', () => {
    expect(engine.search('')).toHaveLength(3);
    expect(engine.search('', 2)).toHaveLength(2);
  });

  it('returns nothing for a non-match', () => {
    expect(engine.search('nonexistent')).toEqual([]);
  });
});

describe('toBits', () => {
  it('left-pads a shortened VCD value with zeros', () => {
    expect(toBits('11', 4)).toBe('0011');
  });

  it('extends a leading unknown across the padding', () => {
    // VCD writes bxx for a 4-bit all-unknown vector.
    expect(toBits('xx', 4)).toBe('xxxx');
  });

  it('expands a single unknown level to the full width', () => {
    expect(toBits('x', 8)).toBe('xxxxxxxx');
    expect(toBits('z', 4)).toBe('zzzz');
  });

  it('truncates an over-wide value to the declared width', () => {
    expect(toBits('11110000', 4)).toBe('0000');
  });
});
