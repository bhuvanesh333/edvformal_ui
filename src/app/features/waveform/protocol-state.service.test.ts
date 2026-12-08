import { afterEach, describe, expect, it, vi } from 'vitest';
import { ok } from '@core/result/Result';
import { fixture, scalar, schemaOf, cyclesParameter } from '@core/services/protocol/__fixtures__/harness';
import {
  createWaveformHarness,
  deferred,
  initializeWaveformTests,
  SESSION,
  TestBed,
} from '../../../test/waveform-harness';
import { ProtocolStateService } from './protocol-state.service';
initializeWaveformTests();
afterEach(() => {
  TestBed.resetTestingModule();
  localStorage.clear();
});
const schema = schemaOf(
  [scalar('req', { role: 'request' }), scalar('gnt', { role: 'grant' })],
  [
    {
      id: 'request-to-grant',
      description: 'Grant follows request',
      severity: 'error',
      check: {
        kind: 'response-window',
        trigger: 'req',
        response: 'gnt',
        maximumCyclesParameter: 'maxLatency',
      },
    },
  ],
  [],
  [cyclesParameter('maxLatency', 4)],
);
const sample = fixture(
  schema,
  { req: ['0', '1', '1', '0', '0'], gnt: ['0', '0', '1', '0', '0'] },
  { maxLatency: 4 },
);
function setup(trace = vi.fn(async () => ok(sample.traces))) {
  const harness = createWaveformHarness({ trace });
  const signals = Object.entries(sample.mapping.signals).map(([name, binding]) => ({
    id: binding.signalId!,
    name,
    scope: 'top',
    type: 'wire',
    width: binding.width ?? 1,
  }));
  harness.waveform.signals.set(signals);
  harness.waveform.sourceName.set('protocol-test.vcd');
  const protocol = TestBed.inject(ProtocolStateService);
  TestBed.tick();
  protocol.select(schema);
  protocol.autoMap();
  return { ...harness, protocol, signals };
}
describe('Angular protocol workspace', () => {
  it('requires fresh validation after a binding or timing setting changes', () => {
    const { protocol } = setup();
    expect(protocol.save()).toBe(false);
    expect(protocol.validate()).toBe(true);
    expect(protocol.canSave()).toBe(true);
    protocol.value('timing', 'maxLatency', 2);
    expect(protocol.canSave()).toBe(false);
    expect(protocol.validate()).toBe(true);
    protocol.bind('req', null);
    expect(protocol.canSave()).toBe(false);
    expect(protocol.validate()).toBe(false);
    expect(protocol.errors().some((issue) => issue.key === 'req')).toBe(true);
  });
  it('analyzes the complete exact trace even when the viewer is zoomed into a small window', async () => {
    const { protocol, waveform, engine } = setup();
    protocol.validate();
    expect(protocol.save()).toBe(true);
    waveform.setWindow(25n, 30n);
    await protocol.run();
    expect(engine.trace).toHaveBeenCalledWith({
      sessionId: SESSION.sessionId,
      signalIds: [0, 1, 2],
      start: '0',
      end: '100',
    });
    expect(protocol.analysis()).toMatchObject({ clockEdges: 5, passed: 1, failed: 0 });
  });
  it('restores saved bindings by path when a new parse assigns different numeric ids', () => {
    const { protocol, waveform, signals } = setup();
    protocol.validate();
    protocol.save();
    waveform.session.set({ ...SESSION, sessionId: 2 });
    waveform.signals.set(signals.map((signal) => ({ ...signal, id: signal.id + 1000 })));
    TestBed.tick();
    expect(protocol.mapping()?.signals['clk']?.signalId).toBe(1000);
    expect(protocol.mapping()?.signals['req']?.signalId).toBe(1001);
    expect(protocol.mappingValid()).toBe(true);
  });
  it('discards late analysis results after the saved mapping is removed', async () => {
    const pending = deferred<ReturnType<typeof ok<typeof sample.traces>>>();
    const { protocol } = setup(vi.fn(() => pending.promise));
    protocol.validate();
    protocol.save();
    const running = protocol.run();
    protocol.discard();
    pending.resolve(ok(sample.traces));
    await running;
    expect(protocol.mapping()).toBeNull();
    expect(protocol.analysis()).toBeNull();
    expect(protocol.analysisBusy()).toBe(false);
  });
});
