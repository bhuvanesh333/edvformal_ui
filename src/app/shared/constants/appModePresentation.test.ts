import { describe, expect, it } from 'vitest';
import { VerificationApp } from '@core/domain/enums';
import { APP_MODE_PRESENTATION, appModeLabel, appModeName, toVerificationApp } from './appModePresentation';

describe('app mode presentation', () => {
  it('names every application in full', () => {
    expect(appModeLabel(VerificationApp.FPV)).toBe('FPV');
    expect(appModeName(VerificationApp.FPV)).toBe('Formal Property Verification');
    expect(appModeLabel(VerificationApp.FCV)).toBe('FCV');
    expect(appModeName(VerificationApp.FCV)).toBe('Formal Connectivity Verification');
  });

  it('describes every mode the enum offers', () => {
    for (const app of Object.values(VerificationApp)) {
      const presentation = APP_MODE_PRESENTATION[app];
      expect(presentation.label).toBeTruthy();
      expect(presentation.name).toBeTruthy();
      expect(presentation.description).toMatch(/\.$/);
      expect(presentation.highlights.length).toBeGreaterThan(0);
    }
  });

  it('falls back to FPV for anything that is not a known mode', () => {
    // Guards the stored per-project mode: a hand-edited or stale value must not
    // put the shell into an application that does not exist.
    expect(toVerificationApp('FCV')).toBe(VerificationApp.FCV);
    // A value stored under the app's old name (before the FCC -> FCV rename)
    // is no longer recognized — falls back rather than crashing.
    expect(toVerificationApp('FCC')).toBe(VerificationApp.FPV);
    expect(toVerificationApp('COVERAGE')).toBe(VerificationApp.FPV);
    expect(toVerificationApp(undefined)).toBe(VerificationApp.FPV);
    expect(toVerificationApp(7)).toBe(VerificationApp.FPV);
  });
});
