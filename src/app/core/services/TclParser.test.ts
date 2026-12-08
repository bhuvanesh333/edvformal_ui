import { describe, expect, it } from 'vitest';
import { createDefaultTclConfig, createSourceEntry, generateTclText } from './TclConfigBuilder';
import { parseTclConfig } from './TclParser';

describe('parseTclConfig', () => {
  it('round-trips browse-added paths that contain a space (e.g. a "Design Files" folder)', () => {
    const original = {
      ...createDefaultTclConfig(),
      sources: [
        createSourceEntry({
          type: 'design',
          format: 'sverilog',
          paths: ['../design/Design Files/prim_arbiter_ppc.sv', '../design/Design Files/prim_assert.sv'].join(
            '\n',
          ),
        }),
      ],
      addFiles: '../design/Design Files/constraints.sdc',
    };
    const text = generateTclText(original);

    const parsed = parseTclConfig(text);

    expect(parsed.sources).toHaveLength(1);
    expect(parsed.sources?.[0].paths).toBe(
      '../design/Design Files/prim_arbiter_ppc.sv\n../design/Design Files/prim_assert.sv',
    );
    expect(parsed.addFiles).toBe('../design/Design Files/constraints.sdc');
  });

  it('round-trips a generated FCV script back into the fields that produced it', () => {
    const original = {
      ...createDefaultTclConfig(),
      appMode: 'FCV' as const,
      topModule: 'chip_top',
      fcvMode: 'extraction' as const,
      extractOnly: true,
      connectivityFile: 'conn.txt',
      version: 'v2',
      rtlName: 'chip_rtl',
    };
    const text = generateTclText(original);

    const parsed = parseTclConfig(text);

    expect(parsed.topModule).toBe('chip_top');
    expect(parsed.fcvMode).toBe('extraction');
    expect(parsed.extractOnly).toBe(true);
    expect(parsed.connectivityFile).toBe('conn.txt');
    expect(parsed.version).toBe('v2');
    expect(parsed.rtlName).toBe('chip_rtl');
  });

  it('recovers sources, defines, parameters and FPV settings', () => {
    const text = [
      'clear -all',
      'set_workdir ./work',
      'set_project demo',
      'set_appmode FPV',
      '',
      'analyze -format sverilog -type design -incdir {./inc} {fifo.sv ctrl.sv}',
      'analyze -format sverilog -type property {props.sv}',
      'add_files {constraints.sdc}',
      'set_define WIDTH 8',
      '',
      'elaborate -top fifo_ctrl -parameter {DEPTH 16 WIDTH 8}',
      'create_clock clk',
      'create_reset rst_n -low',
      '',
      'set_fpv_mode full_proof',
      'set_depth 40',
      'set_cover_check on',
      'set_solver z3',
      '',
      'run_formal',
      'report_results',
    ].join('\n');

    const parsed = parseTclConfig(text);

    expect(parsed.workdir).toBe('./work');
    expect(parsed.project).toBe('demo');
    expect(parsed.topModule).toBe('fifo_ctrl');
    expect(parsed.fpvMode).toBe('full_proof');
    expect(parsed.depth).toBe(40);
    expect(parsed.coverCheck).toBe(true);
    expect(parsed.solver).toBe('z3');
    expect(parsed.reportResults).toBe(true);

    expect(parsed.sources).toHaveLength(2);
    expect(parsed.sources?.[0]).toMatchObject({
      type: 'design',
      paths: 'fifo.sv ctrl.sv',
      incdir: './inc',
    });
    expect(parsed.sources?.[1]).toMatchObject({
      type: 'property',
      paths: 'props.sv',
    });

    expect(parsed.addFiles).toBe('constraints.sdc');
    expect(parsed.defines?.[0]).toMatchObject({ name: 'WIDTH', value: '8' });
    expect(parsed.parameters).toEqual([
      expect.objectContaining({ name: 'DEPTH', value: '16' }),
      expect.objectContaining({ name: 'WIDTH', value: '8' }),
    ]);
  });

  it('keeps an unrecognised, hand-added line in extraScript instead of dropping it', () => {
    const parsed = parseTclConfig('clear -all\nset_appmode FPV\nsome_custom_command -flag value\nrun_formal');
    expect(parsed.extraScript).toBe('some_custom_command -flag value');
  });

  it('recovers an active-high reset (-high)', () => {
    const parsed = parseTclConfig('create_reset rst_n -high');
    expect(parsed.resetName).toBe('rst_n');
    expect(parsed.resetActiveLow).toBe(false);
  });

  it('treats a bare create_reset with no flag as legacy active-high', () => {
    const parsed = parseTclConfig('create_reset rst_n');
    expect(parsed.resetName).toBe('rst_n');
    expect(parsed.resetActiveLow).toBe(false);
  });
});
