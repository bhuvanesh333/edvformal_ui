import { describe, expect, it } from 'vitest';
import { SbyMode } from '../domain/enums';
import type { SbyConfig } from '../domain/models';
import { createDefaultSbyConfig, createEngine, createFileEntry } from './SbyConfigBuilder';
import { SbyValidator } from './SbyValidator';

const validator = new SbyValidator();

const validConfig = (overrides: Partial<SbyConfig> = {}): SbyConfig => ({
  ...createDefaultSbyConfig(),
  topModule: 'soc_top',
  slangFiles: 'rtl/soc_top.v',
  files: [createFileEntry('rtl/soc_top.v', true)],
  ...overrides,
});

const messages = (config: SbyConfig) => validator.validate(config).issues.map((i) => i.message);

describe('SbyValidator', () => {
  it('reports a clean config as valid with a single ok issue', () => {
    const report = validator.validate(validConfig());

    expect(report.isValid).toBe(true);
    expect(report.errorCount).toBe(0);
    expect(report.warningCount).toBe(0);
    expect(report.issues).toHaveLength(1);
    expect(report.issues[0].level).toBe('ok');
  });

  it('counts all six required fields as complete', () => {
    const report = validator.validate(validConfig());

    expect(report.requiredComplete).toBe(6);
    expect(report.requiredTotal).toBe(6);
  });

  it('errors on a missing top module', () => {
    const report = validator.validate(validConfig({ topModule: '   ' }));

    expect(report.isValid).toBe(false);
    expect(report.errorCount).toBeGreaterThan(0);
    expect(messages(validConfig({ topModule: '' })).join(' ')).toContain('Top module is required');
  });

  it('errors on a depth below one', () => {
    expect(validator.validate(validConfig({ depth: 0 })).isValid).toBe(false);
  });

  it('errors on an empty engine list', () => {
    const report = validator.validate(validConfig({ engines: [] }));

    expect(report.isValid).toBe(false);
    expect(messages(validConfig({ engines: [] })).join(' ')).toContain('At least one engine');
  });

  it('errors on an empty [files] section', () => {
    expect(validator.validate(validConfig({ files: [] })).isValid).toBe(false);
  });

  it('warns when a Full Proof has no induction-capable engine', () => {
    const report = validator.validate(
      validConfig({
        mode: SbyMode.Prove,
        engines: [createEngine({ tool: 'smtbmc', solver: 'z3' })],
      }),
    );

    expect(report.isValid).toBe(true);
    expect(report.warningCount).toBe(1);
    // Named for the operator, with the `.sby` literal kept so the message
    // still points at the line in the file.
    expect(report.issues[0].message).toContain('Full Proof');
    expect(report.issues[0].message).toContain('mode prove');
  });

  it('accepts a Full Proof with smtbmc --stept', () => {
    const report = validator.validate(
      validConfig({
        mode: SbyMode.Prove,
        engines: [createEngine({ tool: 'smtbmc', flags: '--stept 5', solver: 'z3' })],
      }),
    );

    expect(report.warningCount).toBe(0);
  });

  it('accepts a Full Proof with abc pdr', () => {
    const report = validator.validate(
      validConfig({
        mode: SbyMode.Prove,
        engines: [createEngine({ tool: 'abc', solver: 'pdr' })],
      }),
    );

    expect(report.warningCount).toBe(0);
  });

  it('warns when a slang file is missing from [files]', () => {
    const report = validator.validate(validConfig({ slangFiles: 'rtl/soc_top.v rtl/missing.sv' }));

    expect(report.warningCount).toBe(1);
    expect(report.issues[0].message).toContain('rtl/missing.sv');
    // A missing declaration is recoverable; it must not block generation.
    expect(report.isValid).toBe(true);
  });

  it('handles backslash continuations in the slang file list', () => {
    const report = validator.validate(
      validConfig({
        slangFiles: 'rtl/soc_top.v \\\n  rtl/fifo.v',
        files: [createFileEntry('rtl/soc_top.v', true), createFileEntry('rtl/fifo.v')],
      }),
    );

    expect(report.warningCount).toBe(0);
  });

  it('accepts a slang entry whose staged name is declared under a different directory', () => {
    // [files] holds the project-relative path; read_slang refers to the staged
    // name. Comparing the two literally would produce a false warning.
    const report = validator.validate(
      validConfig({
        slangFiles: 'soc_top.v',
        files: [createFileEntry('rtl/soc_top.v', true)],
      }),
    );

    expect(report.warningCount).toBe(0);
  });

  it('errors when two [files] entries stage to the same name', () => {
    const report = validator.validate(
      validConfig({
        slangFiles: 'pkg.sv',
        files: [createFileEntry('rtl/a/pkg.sv'), createFileEntry('rtl/b/pkg.sv')],
      }),
    );

    expect(report.isValid).toBe(false);
    expect(report.issues.some((i) => i.message.includes('Duplicate file name "pkg.sv"'))).toBe(true);
  });

  it('does not flag distinct names in different directories', () => {
    const report = validator.validate(
      validConfig({
        slangFiles: 'a.sv b.sv',
        files: [createFileEntry('rtl/x/a.sv'), createFileEntry('rtl/y/b.sv')],
      }),
    );

    expect(report.errorCount).toBe(0);
  });

  it('warns when both assume_asserts and assert_assumes are enabled', () => {
    const report = validator.validate(validConfig({ assumeAsserts: true, assertAssumes: true }));

    expect(report.warningCount).toBe(1);
    expect(report.issues[0].message).toContain('unusual');
  });

  it('accumulates several errors at once', () => {
    const report = validator.validate(
      validConfig({
        topModule: '',
        slangFiles: '',
        files: [],
        engines: [],
        depth: 0,
      }),
    );

    expect(report.errorCount).toBe(5);
    expect(report.requiredComplete).toBe(1);
  });

  it('honours a custom rule set', () => {
    const alwaysFails = new SbyValidator([
      {
        name: 'always',
        evaluate: () => [{ level: 'error' as const, message: 'nope' }],
      },
    ]);

    const report = alwaysFails.validate(validConfig());
    expect(report.isValid).toBe(false);
    expect(report.issues[0].message).toBe('nope');
  });
});
