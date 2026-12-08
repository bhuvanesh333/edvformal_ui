import { describe, expect, it } from 'vitest';
import type { WaveformTrack } from '@core/domain/models/waveform';
import { visibleWaveRows } from './canvasWaveformRenderer';
const tracks = Array.from({ length: 100 }, () => ({}) as WaveformTrack);
describe('visible waveform rows', () => {
  it('includes partially visible rows and clips to the track count', () => {
    expect(visibleWaveRows({ tracks, scrollTop: 0, height: 94 })).toEqual([0, 2]);
    expect(visibleWaveRows({ tracks, scrollTop: 15, height: 94 })).toEqual([0, 3]);
    expect(visibleWaveRows({ tracks, scrollTop: 2970, height: 94 })).toEqual([99, 100]);
    expect(visibleWaveRows({ tracks, scrollTop: 4000, height: 94 })).toEqual([100, 100]);
  });
});
