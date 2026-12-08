import { describe, expect, it, vi } from 'vitest';
import type { RtlLogicCell } from '@core/domain/models';
import type { RtlSchematicPort } from '@core/ports';
import { err, notFound, ok } from '@core/result/Result';
import {
  findModuleInstance,
  findRtlOccurrences,
  findRtlSourceForSignal,
  moduleNameAtLine,
  resolveScopeCells,
} from './rtlSourceResolution';

const cell = (overrides: Partial<RtlLogicCell> & Pick<RtlLogicCell, 'id' | 'pins'>): RtlLogicCell => ({
  name: null,
  statement: null,
  label: overrides.id,
  detail: '',
  type: '$mux',
  symbol: 'generic',
  source: null,
  ...overrides,
});

describe('findRtlSourceForSignal', () => {
  it('prefers the cell driving the signal (an output pin) over one reading it', () => {
    const cells = [
      cell({
        id: 'reader',
        pins: [{ name: 'A', label: 'a', direction: 'input', bits: 1, net: 'sig', constant: null }],
        source: { path: 'a.sv', line: 1 },
      }),
      cell({
        id: 'driver',
        pins: [{ name: 'Y', label: 'y', direction: 'output', bits: 1, net: 'sig', constant: null }],
        source: { path: 'b.sv', line: 2 },
      }),
    ];
    expect(findRtlSourceForSignal(cells, 'sig')).toEqual({ path: 'b.sv', line: 2 });
  });

  it('falls back to a reading cell when nothing in this module drives the signal (a primary input/port)', () => {
    const cells = [
      cell({
        id: 'reader',
        pins: [{ name: 'A', label: 'a', direction: 'input', bits: 1, net: 'clk', constant: null }],
        source: { path: 'a.sv', line: 5 },
      }),
    ];
    expect(findRtlSourceForSignal(cells, 'clk')).toEqual({ path: 'a.sv', line: 5 });
  });

  it("returns null when the signal appears in none of this module's own cells", () => {
    const cells = [
      cell({
        id: 'x',
        pins: [{ name: 'A', label: 'a', direction: 'input', bits: 1, net: 'other', constant: null }],
      }),
    ];
    expect(findRtlSourceForSignal(cells, 'missing')).toBeNull();
  });
});

describe('findRtlOccurrences', () => {
  it('lists every driving cell and every loading cell, not just the first of each', () => {
    const cells = [
      cell({
        id: 'driver1',
        pins: [{ name: 'Y', label: 'y', direction: 'output', bits: 1, net: 'sig', constant: null }],
        source: { path: 'a.sv', line: 1 },
        statement: 'assign sig = a;',
      }),
      cell({
        id: 'driver2',
        pins: [{ name: 'Y', label: 'y', direction: 'output', bits: 1, net: 'sig', constant: null }],
        source: { path: 'a.sv', line: 2 },
        statement: 'assign sig = b;',
      }),
      cell({
        id: 'load1',
        pins: [{ name: 'A', label: 'a', direction: 'input', bits: 1, net: 'sig', constant: null }],
        source: { path: 'a.sv', line: 3 },
        statement: 'out <= sig;',
      }),
    ];
    const { drivers, loads } = findRtlOccurrences(cells, 'sig');
    expect(drivers.map((d) => d.cellId)).toEqual(['driver1', 'driver2']);
    expect(loads.map((l) => l.cellId)).toEqual(['load1']);
  });

  it('skips a matching cell with no source — nothing to navigate to', () => {
    const cells = [
      cell({
        id: 'no-source',
        pins: [{ name: 'Y', label: 'y', direction: 'output', bits: 1, net: 'sig', constant: null }],
        source: null,
      }),
    ];
    const { drivers, loads } = findRtlOccurrences(cells, 'sig');
    expect(drivers).toEqual([]);
    expect(loads).toEqual([]);
  });

  it('lists a cell under both drivers and loads when it has the net on both an output and an input pin', () => {
    const cells = [
      cell({
        id: 'both',
        pins: [
          { name: 'S', label: 's', direction: 'input', bits: 1, net: 'sig', constant: null },
          { name: 'Y', label: 'y', direction: 'output', bits: 1, net: 'sig', constant: null },
        ],
        source: { path: 'a.sv', line: 1 },
      }),
    ];
    const { drivers, loads } = findRtlOccurrences(cells, 'sig');
    expect(drivers.map((d) => d.cellId)).toEqual(['both']);
    expect(loads.map((l) => l.cellId)).toEqual(['both']);
  });

  it('returns empty lists when the signal appears nowhere', () => {
    expect(findRtlOccurrences([], 'sig')).toEqual({ drivers: [], loads: [] });
  });
});

describe('moduleNameAtLine', () => {
  const text = [
    /* 1 */ '// header comment',
    /* 2 */ 'module foo (',
    /* 3 */ '  input clk',
    /* 4 */ ');',
    /* 5 */ '  assign a = clk;',
    /* 6 */ 'endmodule',
    /* 7 */ '',
    /* 8 */ 'module bar;',
    /* 9 */ '  assign b = 1;',
    /* 10 */ 'endmodule',
  ].join('\n');

  it('returns null for a line before any module', () => {
    expect(moduleNameAtLine(text, 1)).toBeNull();
  });

  it('returns the enclosing module for a line inside its body', () => {
    expect(moduleNameAtLine(text, 5)).toBe('foo');
  });

  it('returns the module on its own declaration line, since that line already opened it', () => {
    expect(moduleNameAtLine(text, 2)).toBe('foo');
  });

  it('returns null for a line between two modules (after `endmodule`, before the next `module`)', () => {
    expect(moduleNameAtLine(text, 7)).toBeNull();
  });

  it('returns the second module for a line inside its own body, not the first', () => {
    expect(moduleNameAtLine(text, 9)).toBe('bar');
  });

  it('returns null past the end of the text', () => {
    expect(moduleNameAtLine(text, 100)).toBeNull();
  });
});

describe('resolveScopeCells', () => {
  const topCells = [cell({ id: 'u_controller', name: 'u_controller', symbol: 'instance', pins: [] })];

  it('returns the top module unchanged for a signal declared directly in it (empty scope) — no RTL calls made', async () => {
    const rtlSchematic: RtlSchematicPort = {
      status: vi.fn(),
      generate: vi.fn(),
      logicStatus: vi.fn(),
      logic: vi.fn(),
    };
    const resolution = await resolveScopeCells(rtlSchematic, 'p1', 'top', topCells, '');
    expect(resolution).toEqual({ cells: topCells, module: 'top' });
    expect(rtlSchematic.logic).not.toHaveBeenCalled();
  });

  it('drills one level in without a parentModule, since the cell lives directly in the top module', async () => {
    const nestedCells = [cell({ id: 'reg', pins: [] })];
    const logic = vi.fn().mockResolvedValue(ok({ module: 'controller_fsm', cells: nestedCells } as never));
    const rtlSchematic: RtlSchematicPort = {
      status: vi.fn(),
      generate: vi.fn(),
      logicStatus: vi.fn(),
      logic,
    };

    const resolution = await resolveScopeCells(rtlSchematic, 'p1', 'top', topCells, 'u_controller');

    expect(logic).toHaveBeenCalledWith({ projectId: 'p1', module: 'top', instanceCellId: 'u_controller' });
    expect(resolution).toEqual({ cells: nestedCells, module: 'controller_fsm' });
  });

  it('threads the previous level\'s own module name forward as parentModule for a second level down — the exact bug behind "Couldn\'t find X" on a nested signal', async () => {
    const level1Cells = [
      cell({ id: 'controller_fsm_i', name: 'controller_fsm_i', symbol: 'instance', pins: [] }),
    ];
    const level2Cells = [cell({ id: 'reg', pins: [] })];
    const logic = vi
      .fn()
      .mockResolvedValueOnce(ok({ module: 'controller_fsm', cells: level1Cells } as never))
      .mockResolvedValueOnce(ok({ module: 'controller_fsm$inner', cells: level2Cells } as never));
    const rtlSchematic: RtlSchematicPort = {
      status: vi.fn(),
      generate: vi.fn(),
      logicStatus: vi.fn(),
      logic,
    };

    const resolution = await resolveScopeCells(
      rtlSchematic,
      'p1',
      'top',
      topCells,
      'u_controller.controller_fsm_i',
    );

    expect(logic).toHaveBeenNthCalledWith(1, {
      projectId: 'p1',
      module: 'top',
      instanceCellId: 'u_controller',
    });
    expect(logic).toHaveBeenNthCalledWith(2, {
      projectId: 'p1',
      module: 'top',
      instanceCellId: 'controller_fsm_i',
      parentModule: 'controller_fsm',
    });
    expect(resolution).toEqual({ cells: level2Cells, module: 'controller_fsm$inner' });
  });

  it('stops descending and searches the top module when the first segment matches no instance — a `bind`-attached SVA checker scope (never elaborated, since `bind` files are excluded) being the common real-world case', async () => {
    const rtlSchematic: RtlSchematicPort = {
      status: vi.fn(),
      generate: vi.fn(),
      logicStatus: vi.fn(),
      logic: vi.fn(),
    };
    const resolution = await resolveScopeCells(rtlSchematic, 'p1', 'top', topCells, 'i_some_bound_checker');
    expect(resolution).toEqual({ cells: topCells, module: 'top' });
    expect(rtlSchematic.logic).not.toHaveBeenCalled();
  });

  it('stops at whichever level was last successfully resolved when a bind-style scope segment follows real instances, instead of failing outright — the exact bug behind "Couldn\'t find X" on a signal read from inside a bound SVA checker', async () => {
    const nestedCells = [cell({ id: 'reg', pins: [] })];
    const logic = vi.fn().mockResolvedValue(ok({ module: 'controller_fsm', cells: nestedCells } as never));
    const rtlSchematic: RtlSchematicPort = {
      status: vi.fn(),
      generate: vi.fn(),
      logicStatus: vi.fn(),
      logic,
    };

    const resolution = await resolveScopeCells(
      rtlSchematic,
      'p1',
      'top',
      topCells,
      'u_controller.i_some_bound_checker',
    );

    expect(logic).toHaveBeenCalledTimes(1);
    expect(resolution).toEqual({ cells: nestedCells, module: 'controller_fsm' });
  });

  it('falls back to the last successfully-resolved level when a drill-down call itself fails, instead of surfacing a raw server error', async () => {
    const logic = vi.fn().mockResolvedValue(err(notFound('module')));
    const rtlSchematic: RtlSchematicPort = {
      status: vi.fn(),
      generate: vi.fn(),
      logicStatus: vi.fn(),
      logic,
    };

    const resolution = await resolveScopeCells(rtlSchematic, 'p1', 'top', topCells, 'u_controller');
    expect(resolution).toEqual({ cells: topCells, module: 'top' });
  });

  // A VCD's own outermost `$scope` names the design's top module and is
  // part of every signal's `scope` — even one declared directly inside it
  // (see `VcdParser`'s scope-stack handling) — so `scope` in practice always
  // arrives as `<topModule>` or `<topModule>.<nested...>`, never bare. The
  // bug this guards: without stripping that prefix, the very first lookup
  // tries (and fails) to find an instance literally named `topModule`
  // inside `topModule`'s own elaboration.
  describe("a VCD scope that (as real dumps do) starts with the top module's own name", () => {
    it('treats scope === topModule the same as an empty scope — no RTL calls made', async () => {
      const rtlSchematic: RtlSchematicPort = {
        status: vi.fn(),
        generate: vi.fn(),
        logicStatus: vi.fn(),
        logic: vi.fn(),
      };
      const resolution = await resolveScopeCells(rtlSchematic, 'p1', 'top', topCells, 'top');
      expect(resolution).toEqual({ cells: topCells, module: 'top' });
      expect(rtlSchematic.logic).not.toHaveBeenCalled();
    });

    it('strips the leading "top." before walking a one-level-deep signal', async () => {
      const nestedCells = [cell({ id: 'reg', pins: [] })];
      const logic = vi.fn().mockResolvedValue(ok({ module: 'controller_fsm', cells: nestedCells } as never));
      const rtlSchematic: RtlSchematicPort = {
        status: vi.fn(),
        generate: vi.fn(),
        logicStatus: vi.fn(),
        logic,
      };

      const resolution = await resolveScopeCells(rtlSchematic, 'p1', 'top', topCells, 'top.u_controller');

      expect(logic).toHaveBeenCalledWith({ projectId: 'p1', module: 'top', instanceCellId: 'u_controller' });
      expect(resolution).toEqual({ cells: nestedCells, module: 'controller_fsm' });
    });

    it('strips the leading "top." before walking a two-level-deep signal — the exact reported bug', async () => {
      const level1Cells = [
        cell({ id: 'controller_fsm_i', name: 'controller_fsm_i', symbol: 'instance', pins: [] }),
      ];
      const level2Cells = [cell({ id: 'reg', pins: [] })];
      const logic = vi
        .fn()
        .mockResolvedValueOnce(ok({ module: 'controller_fsm', cells: level1Cells } as never))
        .mockResolvedValueOnce(ok({ module: 'controller_fsm$inner', cells: level2Cells } as never));
      const rtlSchematic: RtlSchematicPort = {
        status: vi.fn(),
        generate: vi.fn(),
        logicStatus: vi.fn(),
        logic,
      };

      const resolution = await resolveScopeCells(
        rtlSchematic,
        'p1',
        'top',
        topCells,
        'top.u_controller.controller_fsm_i',
      );

      expect(logic).toHaveBeenNthCalledWith(1, {
        projectId: 'p1',
        module: 'top',
        instanceCellId: 'u_controller',
      });
      expect(logic).toHaveBeenNthCalledWith(2, {
        projectId: 'p1',
        module: 'top',
        instanceCellId: 'controller_fsm_i',
        parentModule: 'controller_fsm',
      });
      expect(resolution).toEqual({ cells: level2Cells, module: 'controller_fsm$inner' });
    });
  });
});

describe('findModuleInstance', () => {
  it('returns the top module unchanged when it is itself the target — no RTL calls made', async () => {
    const topCells = [cell({ id: 'x', pins: [] })];
    const rtlSchematic: RtlSchematicPort = {
      status: vi.fn(),
      generate: vi.fn(),
      logicStatus: vi.fn(),
      logic: vi.fn(),
    };
    const resolution = await findModuleInstance(rtlSchematic, 'p1', 'top', topCells, 'top');
    expect(resolution).toEqual({ cells: topCells, module: 'top' });
    expect(rtlSchematic.logic).not.toHaveBeenCalled();
  });

  it('finds an instance declared directly in the top module by its type', async () => {
    const topCells = [
      cell({ id: 'u_fsm', symbol: 'instance', detail: 'controller_fsm', pins: [] }),
      cell({ id: 'u_other', symbol: 'instance', detail: 'some_other_module', pins: [] }),
    ];
    const fsmCells = [cell({ id: 'reg', pins: [] })];
    const logic = vi.fn().mockResolvedValue(ok({ module: 'controller_fsm', cells: fsmCells } as never));
    const rtlSchematic: RtlSchematicPort = {
      status: vi.fn(),
      generate: vi.fn(),
      logicStatus: vi.fn(),
      logic,
    };

    const resolution = await findModuleInstance(rtlSchematic, 'p1', 'top', topCells, 'controller_fsm');

    expect(logic).toHaveBeenCalledWith({ projectId: 'p1', module: 'top', instanceCellId: 'u_fsm' });
    expect(logic).toHaveBeenCalledTimes(1);
    expect(resolution).toEqual({ cells: fsmCells, module: 'controller_fsm' });
  });

  it('descends into a non-matching instance to keep looking, threading parentModule for that second-level call', async () => {
    const topCells = [cell({ id: 'u_wrapper', symbol: 'instance', detail: 'wrapper', pins: [] })];
    const wrapperCells = [cell({ id: 'u_fsm', symbol: 'instance', detail: 'controller_fsm', pins: [] })];
    const fsmCells = [cell({ id: 'reg', pins: [] })];
    const logic = vi
      .fn()
      .mockResolvedValueOnce(ok({ module: 'wrapper', cells: wrapperCells } as never))
      .mockResolvedValueOnce(ok({ module: 'controller_fsm', cells: fsmCells } as never));
    const rtlSchematic: RtlSchematicPort = {
      status: vi.fn(),
      generate: vi.fn(),
      logicStatus: vi.fn(),
      logic,
    };

    const resolution = await findModuleInstance(rtlSchematic, 'p1', 'top', topCells, 'controller_fsm');

    expect(logic).toHaveBeenNthCalledWith(1, { projectId: 'p1', module: 'top', instanceCellId: 'u_wrapper' });
    expect(logic).toHaveBeenNthCalledWith(2, {
      projectId: 'p1',
      module: 'top',
      instanceCellId: 'u_fsm',
      parentModule: 'wrapper',
    });
    expect(resolution).toEqual({ cells: fsmCells, module: 'controller_fsm' });
  });

  it('returns null when no instance anywhere in the hierarchy matches', async () => {
    const topCells = [cell({ id: 'u_other', symbol: 'instance', detail: 'unrelated', pins: [] })];
    const logic = vi.fn().mockResolvedValue(ok({ module: 'unrelated', cells: [] } as never));
    const rtlSchematic: RtlSchematicPort = {
      status: vi.fn(),
      generate: vi.fn(),
      logicStatus: vi.fn(),
      logic,
    };

    const resolution = await findModuleInstance(rtlSchematic, 'p1', 'top', topCells, 'nowhere_to_be_found');
    expect(resolution).toBeNull();
  });

  it('only expands one instance of a repeated module type, not every sibling', async () => {
    const topCells = [
      cell({ id: 'u_a', symbol: 'instance', detail: 'leaf', pins: [] }),
      cell({ id: 'u_b', symbol: 'instance', detail: 'leaf', pins: [] }),
    ];
    const logic = vi.fn().mockResolvedValue(ok({ module: 'leaf', cells: [] } as never));
    const rtlSchematic: RtlSchematicPort = {
      status: vi.fn(),
      generate: vi.fn(),
      logicStatus: vi.fn(),
      logic,
    };

    const resolution = await findModuleInstance(rtlSchematic, 'p1', 'top', topCells, 'nowhere_to_be_found');

    expect(logic).toHaveBeenCalledTimes(1);
    expect(resolution).toBeNull();
  });
});
