import { describe, expect, it } from 'vitest';
import {
  DISPLAY_SCALE_OPTIONS,
  DISPLAY_SCALE_PRESENTATION,
  toDisplayScaleId,
} from './displayScalePresentation';

describe('display scale presentation', () => {
  it('leaves the automatic ladder in charge for "auto"', () => {
    expect(DISPLAY_SCALE_PRESENTATION.auto.zoom).toBeNull();
  });

  it('gives every non-auto option a distinct, increasing zoom', () => {
    const zoomed = DISPLAY_SCALE_OPTIONS.filter((id) => id !== 'auto').map(
      (id) => DISPLAY_SCALE_PRESENTATION[id].zoom,
    );

    expect(zoomed).toEqual([...zoomed].sort((a, b) => (a ?? 0) - (b ?? 0)));
    expect(new Set(zoomed).size).toBe(zoomed.length);
  });

  it('matches the 43" option to the automatic ladder\'s top tier', () => {
    // So picking "40-45" display" by hand reproduces exactly what an
    // uncustomized 3840px-wide session already gets automatically.
    expect(DISPLAY_SCALE_PRESENTATION['43'].zoom).toBe(1.6);
  });

  it('falls back to auto for anything unrecognised', () => {
    expect(toDisplayScaleId('75')).toBe('75');
    expect(toDisplayScaleId('120')).toBe('auto');
    expect(toDisplayScaleId(undefined)).toBe('auto');
    expect(toDisplayScaleId(3)).toBe('auto');
  });

  it('every option has a label', () => {
    for (const id of DISPLAY_SCALE_OPTIONS) {
      expect(DISPLAY_SCALE_PRESENTATION[id].label.length).toBeGreaterThan(0);
    }
  });
});
