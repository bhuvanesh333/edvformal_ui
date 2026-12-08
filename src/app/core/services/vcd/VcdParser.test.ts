import { describe, expect, it } from 'vitest';
import { VcdParser, parseTimescaleFemtoseconds } from './VcdParser';
import { valueAt } from './VcdIndex';

const parser = new VcdParser();

const FIFO_VCD = `$date Tue Sep 8 2026 $end
$version edvFormal test $end
$comment a comment with $weird tokens $end
$timescale 1ps $end
$scope module soc_top $end
$var wire 1 ! clk $end
$var wire 1 " rst_n $end
$scope module u_fifo $end
$var reg 4 # wr_ptr [3:0] $end
$var wire 1 $ full $end
$upscope $end
$upscope $end
$enddefinitions $end
#0
0!
0"
b0000 #
0$
#10
1!
#20
0!
1"
b0001 #
#30
1!
b0010 #
1$
`;

describe('VcdParser', () => {
  it('reads the timescale', () => {
    const index = parser.parse(FIFO_VCD);
    expect(index.timescale).toBe('1ps');
    expect(index.timescaleFemtoseconds).toBe(1_000n);
  });

  it('builds the scope tree from $scope/$upscope', () => {
    const index = parser.parse(FIFO_VCD);
    const top = index.root.children[0];

    expect(top.name).toBe('soc_top');
    expect(top.children.map((child) => child.name)).toEqual(['u_fifo']);
    expect(top.children[0].key).toBe('soc_top.u_fifo');
  });

  it('assigns qualified scopes to signals', () => {
    const index = parser.parse(FIFO_VCD);
    const paths = index.signals.map((signal) => `${signal.scope}.${signal.name}`);

    expect(paths).toEqual([
      'soc_top.clk',
      'soc_top.rst_n',
      'soc_top.u_fifo.wr_ptr[3:0]',
      'soc_top.u_fifo.full',
    ]);
  });

  it('keeps the declared bit range on a vector name', () => {
    const index = parser.parse(FIFO_VCD);
    const wrPtr = index.signals.find((signal) => signal.name.startsWith('wr_ptr'));

    expect(wrPtr?.name).toBe('wr_ptr[3:0]');
    expect(wrPtr?.width).toBe(4);
    expect(wrPtr?.type).toBe('reg');
  });

  it('records the time range actually present', () => {
    const index = parser.parse(FIFO_VCD);
    expect(index.minTime).toBe(0n);
    expect(index.maxTime).toBe(30n);
  });

  it('parses scalar changes written without a separator', () => {
    const index = parser.parse(FIFO_VCD);
    const clk = index.tracks[0];

    expect([...clk.times]).toEqual([0n, 10n, 20n, 30n]);
    expect(clk.values).toEqual(['0', '1', '0', '1']);
  });

  it('parses vector changes and lowercases them', () => {
    const index = parser.parse(FIFO_VCD);
    const wrPtr = index.tracks.find((track) => track.signal.name.startsWith('wr_ptr'))!;

    expect([...wrPtr.times]).toEqual([0n, 20n, 30n]);
    expect(wrPtr.values).toEqual(['0000', '0001', '0010']);
  });

  it('collapses a repeated value into the previous change', () => {
    const index = parser.parse(`$var wire 1 ! a $end
$enddefinitions $end
#0
0!
#10
0!
#20
1!
`);
    const track = index.tracks[0];

    // The redundant 0 at #10 must not create a zero-width segment.
    expect([...track.times]).toEqual([0n, 20n]);
    expect(track.values).toEqual(['0', '1']);
  });

  it('overwrites a change written twice at the same timestamp', () => {
    const index = parser.parse(`$var wire 1 ! a $end
$enddefinitions $end
#0
0!
1!
`);
    expect([...index.tracks[0].times]).toEqual([0n]);
    expect(index.tracks[0].values).toEqual(['1']);
  });

  it('shares one identifier code across every signal declared with it', () => {
    const index = parser.parse(`$scope module a $end
$var wire 1 ! shared $end
$upscope $end
$scope module b $end
$var wire 1 ! shared $end
$upscope $end
$enddefinitions $end
#0
1!
`);
    expect(index.signals).toHaveLength(2);
    expect(index.tracks[0].values).toEqual(['1']);
    expect(index.tracks[1].values).toEqual(['1']);
  });

  it('ignores an out-of-order timestamp rather than corrupting the index', () => {
    const index = parser.parse(`$var wire 1 ! a $end
$enddefinitions $end
#0
0!
#100
1!
#50
0!
`);
    // Times must stay ascending or every binary search breaks.
    const times = [...index.tracks[0].times];
    expect(times).toEqual([...times].sort((a, b) => (a < b ? -1 : 1)));
    expect(index.warnings.some((w) => w.includes('out-of-order'))).toBe(true);
  });

  it('parses real and string value changes', () => {
    const index = parser.parse(`$var real 64 ! r $end
$var wire 8 " s $end
$enddefinitions $end
#0
r3.5 !
sIDLE "
`);
    expect(index.tracks[0].values).toEqual(['3.5']);
    expect(index.tracks[1].values).toEqual(['IDLE']);
  });

  it('handles $dumpvars sections', () => {
    const index = parser.parse(`$var wire 1 ! a $end
$enddefinitions $end
$dumpvars
0!
$end
#10
1!
`);
    expect([...index.tracks[0].times]).toEqual([0n, 10n]);
  });

  it('reports progress and finishes at 100', () => {
    const seen: number[] = [];
    parser.parse(FIFO_VCD, {
      onProgress: (p) => seen.push(p),
      progressInterval: 32,
    });

    expect(seen.length).toBeGreaterThan(0);
    expect(seen.at(-1)).toBe(100);
    expect(Math.max(...seen)).toBeLessThanOrEqual(100);
  });

  it('produces a usable index from an empty body', () => {
    const index = parser.parse('$enddefinitions $end\n');
    expect(index.signals).toHaveLength(0);
    // maxTime must stay greater than minTime so the viewport is never degenerate.
    expect(index.maxTime).toBeGreaterThan(index.minTime);
  });

  it('resolves values through valueAt, defaulting to x before the first change', () => {
    const index = parser.parse(FIFO_VCD);
    const clk = index.tracks[0];

    expect(valueAt(clk, 5n)).toBe('0');
    expect(valueAt(clk, 25n)).toBe('0');
    expect(valueAt(clk, 30n)).toBe('1');
    expect(valueAt(clk, 999n)).toBe('1');
  });
});

describe('parseTimescaleFemtoseconds', () => {
  it('converts every VCD unit', () => {
    expect(parseTimescaleFemtoseconds('1fs')).toBe(1n);
    expect(parseTimescaleFemtoseconds('1ps')).toBe(1_000n);
    expect(parseTimescaleFemtoseconds('10ns')).toBe(10_000_000n);
    expect(parseTimescaleFemtoseconds('1us')).toBe(1_000_000_000n);
    expect(parseTimescaleFemtoseconds('1ms')).toBe(1_000_000_000_000n);
    expect(parseTimescaleFemtoseconds('1s')).toBe(1_000_000_000_000_000n);
  });

  it('tolerates whitespace between magnitude and unit', () => {
    expect(parseTimescaleFemtoseconds('100 ps')).toBe(100_000n);
  });

  it('rejects an unrecognised unit', () => {
    expect(parseTimescaleFemtoseconds('1yy')).toBeNull();
    expect(parseTimescaleFemtoseconds('')).toBeNull();
  });
});
