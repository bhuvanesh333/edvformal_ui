import { describe, expect, it } from 'vitest';
import { SbyMode } from '../domain/enums';
import type { SbyConfig } from '../domain/models';
import {
  createDefaultSbyConfig,
  createEngine,
  createFileEntry,
  generateSbyText,
  parseEngineLine,
  toStagedName,
} from './SbyConfigBuilder';

const configFor = (overrides: Partial<SbyConfig> = {}): SbyConfig => ({
  ...createDefaultSbyConfig(),
  topModule: 'soc_top',
  slangFiles: 'rtl/soc_top.v',
  files: [createFileEntry('rtl/soc_top.v', true)],
  // `-D FORMAL` is optional — `SbyConfigBuilder` never assumes it — but most
  // of these fixtures are exercising `read_slang`'s file-list rendering, not
  // the flags field, so it's set here to keep those tests representative of
  // a real formal run rather than one with no defines at all.
  slangFlags: '-D FORMAL',
  ...overrides,
});

describe('generateSbyText', () => {
  it('emits the four mandatory sections in SymbiYosys order', () => {
    const text = generateSbyText(configFor());
    const order = ['[options]', '[engines]', '[script]', '[files]'].map((section) => text.indexOf(section));

    expect(order.every((index) => index >= 0)).toBe(true);
    expect(order).toEqual([...order].sort((a, b) => a - b));
  });

  it('omits keys left at their defaults', () => {
    const text = generateSbyText(configFor());

    expect(text).toContain('mode bmc');
    expect(text).toContain('depth 20');
    // Unset optional keys must not appear at all.
    expect(text).not.toContain('expect');
    expect(text).not.toContain('timeout');
    expect(text).not.toContain('multiclock');
    expect(text).not.toContain('wait on');
  });

  it('emits boolean options as `on` only when enabled', () => {
    const text = generateSbyText(configFor({ multiclock: true, assumeAsserts: true, generateFst: true }));

    expect(text).toContain('multiclock on');
    expect(text).toContain('assume_asserts on');
    expect(text).toContain('fst on');
    expect(text).not.toContain('assert_assumes');
  });

  it('writes prove_depth only for a Full Proof', () => {
    expect(generateSbyText(configFor({ mode: SbyMode.Prove, proveDepth: 12 }))).toContain('prove_depth 12');
    expect(generateSbyText(configFor({ mode: SbyMode.Bmc, proveDepth: 12 }))).not.toContain('prove_depth');
  });

  /*   it('writes cover_assert only in cover mode', () => {
    expect(generateSbyText(configFor({ mode: SbyMode.Cover, coverAssert: true }))).toContain(
      'cover_assert on',
    );
    expect(generateSbyText(configFor({ mode: SbyMode.Bmc, coverAssert: true }))).not.toContain(
      'cover_assert',
    );
  }); */

  it('renders engine tool, flags and solver on one line', () => {
    const text = generateSbyText(
      configFor({
        engines: [createEngine({ tool: 'smtbmc', flags: '--stept 5', solver: 'z3' })],
      }),
    );

    expect(text).toContain('smtbmc --stept 5 z3');
  });

  it('continues read_slang across lines once the file list grows', () => {
    const text = generateSbyText(configFor({ slangFiles: 'a.sv b.sv c.sv' }));

    expect(text).toContain('read_slang -D FORMAL \\\n  a.sv \\\n  b.sv \\\n  c.sv');
  });

  it('keeps read_slang inline for a short file list', () => {
    const text = generateSbyText(configFor({ slangFiles: 'a.sv b.sv' }));

    expect(text).toContain('read_slang -D FORMAL a.sv b.sv');
    expect(text).not.toContain('read_slang -D FORMAL \\');
  });

  it('drops the slang plugin lines when slang is disabled', () => {
    const text = generateSbyText(configFor({ useSlang: false }));

    expect(text).not.toContain('plugin -i');
    expect(text).not.toContain('read_slang');
    expect(text).toContain('prep -top soc_top');
  });

  it('emits a placeholder rather than a broken prep when the top module is blank', () => {
    expect(generateSbyText(configFor({ topModule: '' }))).toContain('prep -top <TOP>');
  });

  it('skips incomplete overrides', () => {
    const text = generateSbyText(
      configFor({
        overrides: [
          { id: 'a', task: 'deep', key: 'depth', value: '80' },
          { id: 'b', task: '', key: 'depth', value: '10' },
        ],
      }),
    );

    expect(text).toContain('deep: depth 80');
    expect(text).not.toContain(': depth 10');
  });

  it('omits the overrides section entirely when there are none', () => {
    expect(generateSbyText(configFor())).not.toContain('[overrides]');
  });
});

describe('read_slang staged names', () => {
  /**
   * sby copies [files] into the work directory's src/ flat, so a read command
   * referencing a directory path fails at elaboration. Verified against
   * sby 0.67: directory paths give rc=16, staged names give DONE (PASS, rc=0).
   */
  it('strips directories so the read resolves in the work directory', () => {
    const text = generateSbyText(
      configFor({
        slangFiles: 'rtl/soc_top.v rtl/fifo/fifo_ctrl.v rtl/arb/rr_arbiter.v',
        files: [
          createFileEntry('rtl/soc_top.v', true),
          createFileEntry('rtl/fifo/fifo_ctrl.v'),
          createFileEntry('rtl/arb/rr_arbiter.v'),
        ],
      }),
    );

    expect(text).toContain('read_slang -D FORMAL \\\n  soc_top.v \\\n  fifo_ctrl.v \\\n  rr_arbiter.v');
    expect(text).not.toContain('read_slang -D FORMAL \\\n  rtl/');
  });

  it('keeps the full paths in [files], which sby resolves from the project root', () => {
    const text = generateSbyText(
      configFor({
        slangFiles: 'rtl/fifo/fifo_ctrl.v',
        files: [createFileEntry('rtl/fifo/fifo_ctrl.v')],
      }),
    );

    expect(text).toContain('[files]\nrtl/fifo/fifo_ctrl.v');
  });

  it('de-duplicates names that collapse to the same staged file', () => {
    const text = generateSbyText(configFor({ slangFiles: 'a/pkg.sv a/pkg.sv b/other.sv' }));

    expect(text).toContain('read_slang -D FORMAL pkg.sv other.sv');
  });

  it('handles backslash continuations already present in the field', () => {
    const text = generateSbyText(configFor({ slangFiles: 'rtl/a.sv \\\n  rtl/b.sv' }));

    expect(text).toContain('read_slang -D FORMAL a.sv b.sv');
  });
});

describe('toStagedName', () => {
  it('reduces a path to the name sby stages it under', () => {
    expect(toStagedName('rtl/fifo/fifo_ctrl.v')).toBe('fifo_ctrl.v');
    expect(toStagedName('../include/dma_pkg.svh')).toBe('dma_pkg.svh');
  });

  it('leaves a bare name untouched', () => {
    expect(toStagedName('soc_top.v')).toBe('soc_top.v');
  });
});

describe('parseEngineLine', () => {
  it('splits tool, flags and solver', () => {
    const engine = parseEngineLine('smtbmc --stept 5 z3');

    expect(engine.tool).toBe('smtbmc');
    expect(engine.flags).toBe('--stept 5');
    expect(engine.solver).toBe('z3');
  });

  it('handles a bare tool and solver', () => {
    const engine = parseEngineLine('abc pdr');

    expect(engine.tool).toBe('abc');
    expect(engine.flags).toBe('');
    expect(engine.solver).toBe('pdr');
  });

  it('falls back to the tool default solver when only a tool is given', () => {
    const engine = parseEngineLine('btor');

    expect(engine.tool).toBe('btor');
    expect(engine.solver).toBe('btormc');
  });

  it('coerces an unknown tool to smtbmc rather than producing an invalid engine', () => {
    expect(parseEngineLine('nonexistent-tool foo').tool).toBe('smtbmc');
  });

  it('round-trips through the generator', () => {
    const line = 'smtbmc --stept 5 bitwuzla';
    const text = generateSbyText(configFor({ engines: [parseEngineLine(line)] }));

    expect(text).toContain(line);
  });
});
