import { describe, expect, it } from 'vitest';
import { SbyMode } from '@core/domain/enums';
import {
  SBY_MODE_PRESENTATION,
  sbyModeDescription,
  sbyModeLabel,
  sbyModeTagColor,
} from './sbyModePresentation';

describe('sby mode presentation', () => {
  /**
   * The whole point of the split: the words are ours, the values are
   * SymbiYosys's. If someone ever "renames" the enum values to match the new
   * labels, every generated `.sby` becomes invalid and every saved project
   * stops parsing — so the literals are pinned here.
   */
  it('keeps the .sby literals untouched by the rename', () => {
    expect(SbyMode.Bmc).toBe('bmc');
    expect(SbyMode.Prove).toBe('prove');
  });

  it('names bmc a Bounded Proof and prove a Full Proof', () => {
    expect(sbyModeLabel('bmc')).toBe('Bounded Proof');
    expect(sbyModeLabel('prove')).toBe('Full Proof');
  });

  it('passes through a mode this build no longer offers', () => {
    // Cover and Liveness were dropped from the picker; a file that still uses
    // one must read back as itself rather than as a Bounded Proof.
    expect(sbyModeLabel('cover')).toBe('cover');
    expect(sbyModeLabel('live')).toBe('live');
  });

  it('falls back to sby’s own default when a file omits the mode', () => {
    expect(sbyModeLabel(undefined)).toBe('Bounded Proof');
    expect(sbyModeLabel(null)).toBe('Bounded Proof');
    expect(sbyModeLabel('')).toBe('Bounded Proof');
  });

  it('passes an unknown mode through verbatim', () => {
    // A hand-written .sby may carry a mode this build does not know; inventing
    // a friendly name for it would misreport the file.
    expect(sbyModeLabel('experimental')).toBe('experimental');
    expect(sbyModeDescription('experimental')).toBeUndefined();
    expect(sbyModeTagColor('experimental')).toBe('default');
  });

  it('describes every mode it names', () => {
    for (const mode of Object.values(SbyMode)) {
      const presentation = SBY_MODE_PRESENTATION[mode];
      expect(presentation.label).toBeTruthy();
      expect(presentation.description).toMatch(/\.$/);
      expect(presentation.tagColor).toBeTruthy();
    }
  });

  it('gives each mode a distinct name and colour', () => {
    const entries = Object.values(SBY_MODE_PRESENTATION);
    expect(new Set(entries.map((entry) => entry.label)).size).toBe(entries.length);
    expect(new Set(entries.map((entry) => entry.tagColor)).size).toBe(entries.length);
  });
});
