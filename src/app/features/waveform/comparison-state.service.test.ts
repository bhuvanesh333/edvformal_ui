import { afterEach, describe, expect, it, vi } from 'vitest';
import { ok, err, domainError } from '@core/result/Result';
import type { VcdSignal } from '@core/domain/models/vcd';
import {
  createWaveformHarness,
  deferred,
  EMPTY_COMPARISON,
  initializeWaveformTests,
  SIGNALS,
  TestBed,
} from '../../../test/waveform-harness';
initializeWaveformTests();
afterEach(() => TestBed.resetTestingModule());
const draft = {
  name: 'clk vs enable',
  leftSignalPath: 'tb.clk',
  rightSignalPath: 'tb.enable',
  rightSource: 'primary' as const,
  operation: 'equal' as const,
  unknownPolicy: 'strict' as const,
  mask: '',
  rightOffset: 0,
};
describe('Angular comparison workspace', () => {
  it('says so when the two dumps share no matching signal pairs', async () => {
    const { comparison } = createWaveformHarness({
      hierarchy: vi.fn(async () => ok([{ ...SIGNALS[0]!, id: 900, name: 'unrelated', path: ['other'] }])),
    });
    await comparison.openReference({ kind: 'text', name: 'reference.vcd', text: '' });
    comparison.autoMap({ operation: 'equal', unknownPolicy: 'strict', rightOffset: 0 });
    expect(comparison.error()).toBe('No matching signal pairs found between the two dumps.');
  });
  it('resolves reference signals by path, compares the visible window, and preserves the selected policy and offset', async () => {
    const references = SIGNALS.map((signal) => ({ ...signal, id: signal.id + 200 }));
    const { waveform, comparison, engine } = createWaveformHarness({
      hierarchy: vi.fn(async () => ok(references)),
    });
    await comparison.openReference({ kind: 'text', name: 'reference.vcd', text: '' });
    waveform.setWindow(25n, 75n);
    comparison.autoMap({ operation: 'xor', unknownPolicy: 'wildcard', rightOffset: 3 });
    await comparison.run();
    expect(engine.compare).toHaveBeenCalledTimes(3);
    expect(vi.mocked(engine.compare).mock.calls[0]?.[0]).toMatchObject({
      leftSessionId: 1,
      leftSignalId: 1,
      rightSessionId: 101,
      rightSignalId: 201,
      start: '25',
      end: '75',
      operation: 'xor',
      unknownPolicy: 'wildcard',
      rightOffset: 3,
    });
    expect(comparison.totals().analyzed).toBe(3);
    expect(comparison.resultWindow()).toEqual({ start: '25', end: '75' });
  });
  it('discards a running result when its rule is removed', async () => {
    const pending = deferred<ReturnType<typeof ok<typeof EMPTY_COMPARISON>>>();
    const { comparison } = createWaveformHarness({ compare: () => pending.promise });
    comparison.addRule(draft);
    const run = comparison.run();
    comparison.remove(comparison.rules()[0]!.id);
    pending.resolve(ok(EMPTY_COMPARISON));
    await run;
    expect(comparison.results()).toEqual({});
    expect(comparison.busy()).toBe(false);
  });
  it('closes a reference session that finishes opening after the user cancels it', async () => {
    const pending = deferred<ReturnType<typeof ok<readonly VcdSignal[]>>>();
    const { comparison, engine } = createWaveformHarness({ hierarchy: () => pending.promise });
    const opening = comparison.openReference({ kind: 'text', name: 'old.vcd', text: '' });
    await Promise.resolve();
    comparison.closeReference();
    pending.resolve(ok(SIGNALS));
    await opening;
    expect(comparison.reference()).toBeNull();
    expect(comparison.referenceName()).toBeNull();
    expect(engine.close).toHaveBeenCalledWith(101);
  });
  it('closes the allocated session when reference hierarchy loading fails', async () => {
    const { comparison, engine } = createWaveformHarness({
      hierarchy: async () => err(domainError('PARSE_FAILED', 'Invalid hierarchy')),
    });
    await comparison.openReference({ kind: 'text', name: 'bad.vcd', text: '' });
    expect(engine.close).toHaveBeenCalledWith(101);
    expect(comparison.error()).toBe('Invalid hierarchy');
    expect(comparison.referenceLoading()).toBe(false);
  });
  it('removes reference rules when the reference closes while retaining comparisons within the primary dump', async () => {
    const { comparison } = createWaveformHarness();
    comparison.addRule(draft);
    comparison.addRule({ ...draft, rightSource: 'reference' });
    comparison.closeReference();
    expect(comparison.rules()).toHaveLength(1);
    expect(comparison.rules()[0]?.rightSource).toBe('primary');
  });
});
