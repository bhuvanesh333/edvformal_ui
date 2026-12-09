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

  it('searches the chosen signal in the chosen mode, sending value only in value mode', async () => {
    const findTransition = vi.fn(async () => ok({ time: '40', value: '1' }));
    const { waveform } = createWaveformHarness({ findTransition });
    waveform.transitionSearchSignalId.set(2);
    waveform.transitionSearchMode.set('rising');
    waveform.cursor.set(10n);
    await waveform.searchTransition(1);
    expect(findTransition).toHaveBeenLastCalledWith(
      expect.objectContaining({ signalIds: [2], from: '10', direction: 1, mode: 'rising' }),
    );
    expect(findTransition.mock.calls.at(-1)![0]).not.toHaveProperty('value');
    expect(waveform.cursor()).toBe(40n);
    expect(waveform.navigationStatus()).toContain('value 1');
    waveform.transitionSearchMode.set('value');
    waveform.transitionSearchValue.set('0x1A');
    await waveform.searchTransition(-1);
    expect(findTransition.mock.calls.at(-1)![0]).toMatchObject({ mode: 'value', value: '0x1A' });
  });

  it('searches every wave signal by default and reports empty results and empty waves', async () => {
    const { waveform, engine } = createWaveformHarness();
    await waveform.searchTransition(-1);
    expect(vi.mocked(engine.findTransition).mock.calls[0]![0].signalIds).toEqual([1, 2, 3]);
    expect(waveform.navigationStatus()).toBe('No transition found before the cursor.');
    waveform.clearSignals();
    await waveform.searchTransition(1);
    expect(waveform.navigationStatus()).toBe('Add a signal to the wave first.');
  });

  it('applies the common radix to all, clears markers and clears the wave', () => {
    const { waveform } = createWaveformHarness();
    waveform.setSignalRadix(2, 'decimal');
    waveform.applyRadixToAll();
    expect(waveform.radixById()).toEqual({});
    waveform.markerPairs.set([{ index: 1, a: '1', b: null }]);
    waveform.clearMarkers();
    expect(waveform.markerPairs()).toEqual([]);
    waveform.toggleBus(2);
    waveform.clearSignals();
    expect(waveform.selectedIds()).toEqual([]);
    expect(waveform.expandedBusIds().size).toBe(0);
  });

  describe('viewport navigation (matches React useWaveformViewport)', () => {
    const opened = async () => {
      const { waveform } = createWaveformHarness();
      await waveform.open({ kind: 'text', name: 'a.vcd', text: 'trace' });
      return waveform;
    };

    it('zooms in by 0.7 around the window centre', async () => {
      const w = await opened();
      w.setWindow(20n, 80n);
      w.zoom(0.7);
      expect([w.start(), w.end()]).toEqual([29n, 71n]);
    });

    it('zooms out by 1.4 around the centre and clamps to the session', async () => {
      const w = await opened();
      w.setWindow(20n, 80n);
      w.zoom(1.4);
      expect([w.start(), w.end()]).toEqual([8n, 92n]);
      w.zoom(1.4);
      expect(w.end() - w.start()).toBe(100n);
      expect([w.start(), w.end()]).toEqual([0n, 100n]);
    });

    it('zooms toward an anchor ratio and never drops below 2 ticks', async () => {
      const w = await opened();
      w.setWindow(0n, 10n);
      w.zoom(0.7, 0);
      expect(w.start()).toBe(0n);
      for (let i = 0; i < 20; i++) w.zoom(0.7);
      expect(w.end() - w.start()).toBe(2n);
    });

    it('pans by a quarter span and slides back inside the bounds', async () => {
      const w = await opened();
      w.setWindow(20n, 60n);
      w.pan(1);
      expect([w.start(), w.end()]).toEqual([30n, 70n]);
      w.pan(-1);
      w.pan(-1);
      w.pan(-1);
      expect([w.start(), w.end()]).toEqual([0n, 40n]);
    });

    it('fit shows the whole trace', async () => {
      const w = await opened();
      w.setWindow(20n, 60n);
      w.fit();
      expect([w.start(), w.end()]).toEqual([0n, 100n]);
    });

    it('centerOn keeps the span and clamps', async () => {
      const w = await opened();
      w.setWindow(0n, 20n);
      w.centerOn(50n);
      expect([w.start(), w.end()]).toEqual([40n, 60n]);
      w.centerOn(2n);
      expect([w.start(), w.end()]).toEqual([0n, 20n]);
    });
  });
});
