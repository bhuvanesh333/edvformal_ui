import { describe, expect, it } from 'vitest';
import { createDefaultTclConfig, generateTclText } from './TclConfigBuilder';

describe('TclConfigBuilder — FCV mode', () => {
  const fcvConfig = (overrides: Partial<ReturnType<typeof createDefaultTclConfig>> = {}) => ({
    ...createDefaultTclConfig(),
    appMode: 'FCV' as const,
    ...overrides,
  });

  it('emits a plain check line', () => {
    const text = generateTclText(fcvConfig({ fcvMode: 'check', connectivityFile: 'conn.txt' }));
    expect(text).toContain('set_fcv_mode check');
    expect(text).not.toContain('extract_only');
  });

  it('emits a plain extraction line for complete extraction', () => {
    const text = generateTclText(fcvConfig({ fcvMode: 'extraction', extractOnly: false }));
    expect(text).toContain('set_fcv_mode extraction\n');
    expect(text).not.toContain('extract_only');
  });

  it('appends -extract_only when extraction is extract-only', () => {
    const text = generateTclText(fcvConfig({ fcvMode: 'extraction', extractOnly: true }));
    expect(text).toContain('set_fcv_mode extraction -extract_only');
  });

  it('ignores extractOnly when mode is check', () => {
    const text = generateTclText(
      fcvConfig({
        fcvMode: 'check',
        extractOnly: true,
        connectivityFile: 'conn.txt',
      }),
    );
    expect(text).toContain('set_fcv_mode check');
    expect(text).not.toContain('extract_only');
  });
});

describe('TclConfigBuilder — set_project identifier sanitization', () => {
  it('converts a hyphen to an underscore — edvformal rejects a hyphenated set_project name', () => {
    const text = generateTclText({
      ...createDefaultTclConfig(),
      project: 'Test-Project1',
    });
    expect(text).toContain('set_project Test_Project1');
    expect(text).not.toContain('set_project Test-Project1');
  });

  it('leaves an already-valid identifier untouched', () => {
    const text = generateTclText({
      ...createDefaultTclConfig(),
      project: 'fifo_proof',
    });
    expect(text).toContain('set_project fifo_proof');
  });
});

describe('TclConfigBuilder — create_reset polarity', () => {
  it('appends -low when reset is active-low', () => {
    const text = generateTclText({
      ...createDefaultTclConfig(),
      resetName: 'rst_n',
      resetActiveLow: true,
    });
    expect(text).toContain('create_reset rst_n -low');
  });

  it('appends -high when reset is active-high', () => {
    const text = generateTclText({
      ...createDefaultTclConfig(),
      resetName: 'rst_n',
      resetActiveLow: false,
    });
    expect(text).toContain('create_reset rst_n -high');
  });
});
