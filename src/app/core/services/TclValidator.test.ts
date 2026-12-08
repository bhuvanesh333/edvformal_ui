import { describe, expect, it } from 'vitest';
import { createDefaultTclConfig, createSourceEntry } from './TclConfigBuilder';
import { tclValidator } from './TclValidator';

describe('required-fields rule', () => {
  it('accepts a design source that only has a -f filelist, no plain paths', () => {
    const report = tclValidator.validate({
      ...createDefaultTclConfig(),
      project: 'demo',
      topModule: 'top',
      sources: [createSourceEntry({ type: 'design', fileList: '../design/filelist.f' })],
    });

    expect(report.issues.some((issue) => issue.message.includes('design source'))).toBe(false);
    expect(report.issues.some((issue) => issue.message.includes('At least one source'))).toBe(false);
  });

  it('still requires a design source when neither paths nor filelist is set', () => {
    const report = tclValidator.validate({
      ...createDefaultTclConfig(),
      project: 'demo',
      topModule: 'top',
      sources: [createSourceEntry({ type: 'design' })],
    });

    expect(report.issues).toContainEqual(
      expect.objectContaining({
        level: 'error',
        message: expect.stringContaining('design source'),
      }),
    );
  });
});

describe('timeout-order rule', () => {
  it('warns when the property timeout exceeds the overall timeout', () => {
    const report = tclValidator.validate({
      ...createDefaultTclConfig(),
      timeout: '600',
      propertyTimeout: 3600,
    });

    expect(report.issues).toContainEqual(
      expect.objectContaining({ level: 'warning', field: 'propertyTimeout' }),
    );
  });

  it('does not warn when the property timeout is within the overall timeout', () => {
    const report = tclValidator.validate({
      ...createDefaultTclConfig(),
      timeout: '3600',
      propertyTimeout: 600,
    });

    expect(report.issues.some((issue) => issue.field === 'propertyTimeout')).toBe(false);
  });

  it('is silent when either timeout is unset', () => {
    const noOverall = tclValidator.validate({
      ...createDefaultTclConfig(),
      timeout: '',
      propertyTimeout: 3600,
    });
    expect(noOverall.issues.some((issue) => issue.field === 'propertyTimeout')).toBe(false);

    const noProperty = tclValidator.validate({
      ...createDefaultTclConfig(),
      timeout: '600',
      propertyTimeout: null,
    });
    expect(noProperty.issues.some((issue) => issue.field === 'propertyTimeout')).toBe(false);
  });
});
