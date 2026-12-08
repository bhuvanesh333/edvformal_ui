import { afterEach, describe, expect, it } from 'vitest';
import { ok } from '@core/result/Result';
import {
  createWaveformHarness,
  deferred,
  initializeWaveformTests,
  TestBed,
} from '../../../test/waveform-harness';
import { TracePanelStateService } from './trace-panel-state.service';
initializeWaveformTests();
afterEach(() => TestBed.resetTestingModule());
describe('Floating trace viewer', () => {
  it('cancels a pending trace load when the panel closes', async () => {
    const pending = deferred<ReturnType<typeof ok<string>>>();
    const { waveform, engine } = createWaveformHarness({}, { readFile: () => pending.promise });
    const panel = TestBed.inject(TracePanelStateService);
    const opening = panel.open({ projectId: 'p', path: 'run/trace.vcd', name: 'property', topModule: 'top' });
    panel.close();
    pending.resolve(ok('old trace'));
    await opening;
    expect(panel.mode()).toBe('closed');
    expect(panel.target()).toBeNull();
    expect(waveform.session()).toBeNull();
    expect(engine.open).not.toHaveBeenCalled();
  });
  it('keeps the loaded trace alive while minimizing and restoring the panel', async () => {
    const { waveform, engine } = createWaveformHarness();
    const panel = TestBed.inject(TracePanelStateService);
    const target = { projectId: 'p', path: 'run/trace.vcd', name: 'property', topModule: 'top' };
    await panel.open(target);
    panel.minimize();
    expect(panel.mode()).toBe('minimized');
    expect(waveform.session()).not.toBeNull();
    await panel.open(target);
    expect(panel.mode()).toBe('docked');
    expect(engine.open).toHaveBeenCalledTimes(1);
  });
});
