import { afterEach, describe, expect, it, vi } from 'vitest';
import { ok } from '@core/result/Result';
import type { VcdRangeResult } from '@core/domain/models/vcd';
import {
  createWaveformHarness,
  deferred,
  initializeWaveformTests,
  SIGNALS,
  TestBed,
} from '../../../test/waveform-harness';
initializeWaveformTests();
afterEach(() => {
  TestBed.resetTestingModule();
  vi.useRealTimers();
});
describe('Angular waveform state', () => {
  it('selects only the first case-insensitive match for a preferred name across nested scopes', async () => {
    const { waveform } = createWaveformHarness({
      hierarchy: vi.fn(async () => ok([...SIGNALS, { ...SIGNALS[0]!, id: 4, scope: 'tb.child' }])),
    });
    await waveform.open({ kind: 'text', name: 'nested.vcd', text: 'trace' }, ['CLK', 'enable', 'clk']);
    expect(waveform.selectedIds()).toEqual([1, 3]);
    expect(waveform.signals()).toHaveLength(4);
  });
  it('hides group members without losing the selected signals, and restores them when ungrouped', () => {
    const { waveform } = createWaveformHarness();
    waveform.highlightedIds.set([1, 2]);
    waveform.createGroup(null, 'Bus');
    const group = waveform.groups()[0]!;
    waveform.toggleGroupVisible(group.id);
    expect(waveform.tracks().map((track) => track.signal.id)).toEqual([3]);
    expect(waveform.selectedIds()).toEqual([1, 2, 3]);
    waveform.dissolveGroup(group.id);
    expect(waveform.tracks().map((track) => track.signal.id)).toEqual([1, 2, 3]);
  });
  it('derives expanded bus bit transitions from one vector request and formats exact cursor values', async () => {
    vi.useFakeTimers();
    const { waveform, engine } = createWaveformHarness();
    waveform.toggleBus(2);
    TestBed.tick();
    await vi.advanceTimersByTimeAsync(70);
    const bit = waveform.tracks().find((track) => track.signal.id === 2 && track.bit === 3)!;
    expect(waveform.changes()[bit.key]).toEqual([
      ['0', '0'],
      ['10', '1'],
    ]);
    expect(vi.mocked(engine.range).mock.calls.at(-1)?.[0].signalIds).toEqual([1, 2, 3]);
    await waveform.selectTime(10n);
    expect(waveform.valueFor(bit)).toBe('1');
    const vector = waveform.tracks().find((track) => track.signal.id === 2 && track.bit === null)!;
    waveform.setSignalRadix(2, 'decimal');
    expect(waveform.valueFor(vector)).toBe('10');
    expect(waveform.valueFor(bit)).toBe('1');
  });
  it('rejects a stale range response as soon as a new window is requested, before its debounce expires', async () => {
    vi.useFakeTimers();
    const old = deferred<ReturnType<typeof ok<VcdRangeResult>>>();
    const { waveform, engine } = createWaveformHarness({ range: vi.fn(() => old.promise) });
    await vi.advanceTimersByTimeAsync(70);
    expect(engine.range).toHaveBeenCalledTimes(1);
    waveform.setWindow(20n, 40n);
    TestBed.tick();
    old.resolve(ok({ '1': [['0', 'stale']] }));
    await Promise.resolve();
    expect(waveform.changes()).toEqual({});
  });
  it('keeps marker times lossless above the safe integer range', () => {
    const { waveform } = createWaveformHarness();
    waveform.placeMarker(9007199254740993n);
    waveform.placeMarker(9007199254741001n);
    expect(waveform.markerPairs()).toEqual([{ index: 1, a: '9007199254740993', b: '9007199254741001' }]);
  });
  it('does not let an older project trace read replace a newer local trace', async () => {
    const pending = deferred<ReturnType<typeof ok<string>>>();
    const { waveform, engine } = createWaveformHarness({}, { readFile: () => pending.promise });
    const old = waveform.openProjectTrace('p', 'old.vcd', 'old');
    await waveform.open({ kind: 'text', text: 'new contents', name: 'new.vcd' });
    pending.resolve(ok('old contents'));
    await old;
    expect(waveform.sourceName()).toBe('new.vcd');
    expect(engine.open).toHaveBeenCalledTimes(1);
  });
});
