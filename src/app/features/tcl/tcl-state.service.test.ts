import '@angular/compiler';
import { createEnvironmentInjector, runInInjectionContext, type EnvironmentInjector } from '@angular/core';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { SERVICE_CONTAINER, TOKENS } from '@core/di/providers';
import type { WorkspaceFilesPort } from '@core/ports';
import { ok } from '@core/result/Result';
import { Container } from '@infra/container/Container';
import { TclStateService } from './tcl-state.service';

const injectors: EnvironmentInjector[] = [];
afterEach(() => injectors.splice(0).forEach((injector) => injector.destroy()));

function setup(extra: Partial<WorkspaceFilesPort> = {}) {
  const stopWatch = vi.fn();
  const watch = vi.fn(() => stopWatch);
  const readFile = vi.fn(async () =>
    ok(
      'set_project old_project\nset_appmode FPV\nanalyze -format sverilog -type design {../design/top.sv}\n',
    ),
  );
  const container = new Container().registerValue(TOKENS.WorkspaceFiles, {
    readFile,
    watch,
    ...extra,
  } as unknown as WorkspaceFilesPort);
  const injector = createEnvironmentInjector(
    [{ provide: SERVICE_CONTAINER, useValue: container }],
    null as unknown as EnvironmentInjector,
  );
  injectors.push(injector);
  return { state: runInInjectionContext(injector, () => new TclStateService()), readFile, watch, stopWatch };
}

describe('TCL project identity', () => {
  it('keeps the active project and FCV mode when loading and resetting an older script', async () => {
    const { state } = setup();
    await state.connect('project', 'current_project', 'top', 'FCV');
    expect(state.config()).toMatchObject({ project: 'current_project', appMode: 'FCV' });
    expect(state.config().sources.map((source) => source.type)).toEqual(['design', 'property']);
    expect(state.config().sources[0]?.paths).toContain('top.sv');
    state.reset();
    expect(state.config()).toMatchObject({ project: 'current_project', appMode: 'FCV', topModule: 'top' });
  });

  it('switches verification mode without reloading or losing edited form fields', async () => {
    const { state, readFile } = setup();
    await state.connect('project', 'current_project', 'top', 'FPV');
    state.field('topModule', 'edited_top');
    await state.connect('project', 'current_project', 'top', 'FCV');
    expect(state.config()).toMatchObject({ appMode: 'FCV', topModule: 'edited_top' });
    expect(readFile).toHaveBeenCalledTimes(1);
  });
});

describe('TCL external file synchronization', () => {
  it('reloads clean drafts while preserving the active project identity', async () => {
    const { state, readFile } = setup();
    await state.connect('p', 'current', 'top', 'FCV');
    readFile.mockResolvedValue(ok('set_project other\nelaborate -top changed\n'));
    await state.synchronize();
    expect(state.config()).toMatchObject({ project: 'current', appMode: 'FCV', topModule: 'changed' });
  });
  it('preserves an edited draft until explicit discard', async () => {
    const { state, readFile } = setup();
    await state.connect('p', 'current', 'top');
    state.field('topModule', 'draft');
    readFile.mockResolvedValue(ok('elaborate -top external\n'));
    await state.synchronize();
    expect(state.config().topModule).toBe('draft');
    expect(state.externalChangePending()).toBe(true);
    await state.synchronize(true);
    expect(state.config().topModule).toBe('external');
    expect(state.externalChangePending()).toBe(false);
  });
  it('disconnects the old watcher and rejects late project loads', async () => {
    const { state, readFile, stopWatch } = setup();
    let resolve!: (value: ReturnType<typeof ok<string>>) => void;
    readFile.mockImplementationOnce(() => new Promise((done) => (resolve = done)));
    const old = state.connect('old', 'old', 'old');
    await state.connect('new', 'new', 'new');
    resolve(ok('elaborate -top obsolete\n'));
    await old;
    expect(state.config().project).toBe('new');
    expect(state.config().topModule).not.toBe('obsolete');
    expect(stopWatch).toHaveBeenCalledOnce();
  });
});

it('keeps the newest external refresh when responses arrive out of order', async () => {
  const { state, readFile } = setup();
  await state.connect('p', 'current', 'top');
  let finish!: (value: ReturnType<typeof ok<string>>) => void;
  readFile.mockImplementationOnce(() => new Promise((resolve) => (finish = resolve)));
  const old = state.synchronize();
  readFile.mockResolvedValue(ok('elaborate -top newest\n'));
  await state.synchronize();
  finish(ok('elaborate -top obsolete\n'));
  await old;
  expect(state.config().topModule).toBe('newest');
});

it('prefills project sources and discovers top-module candidates without replacing existing source paths', async () => {
  const listDirectory = vi.fn(async () =>
    ok({
      path: '',
      truncated: false,
      entries: [
        { name: 'chip.sv', path: 'design/chip.sv', isDirectory: false },
        { name: 'checks.sva', path: 'props/checks.sva', isDirectory: false },
      ],
    }),
  );
  const readFile = vi.fn(async (_id: string, path: string) =>
    ok(
      path.endsWith('run.tcl')
        ? ''
        : path.endsWith('.sva')
          ? 'module checks; endmodule'
          : 'module chip; endmodule',
    ),
  );
  const { state } = setup({ listDirectory, readFile } as unknown as Partial<WorkspaceFilesPort>);
  await state.connect('p', 'project', 'chip');
  await vi.waitFor(() => expect(state.moduleCandidates()).toContain('checks'));
  expect(state.config().sources.find((source) => source.type === 'design')?.paths).toBe('../design/chip.sv');
  expect(state.config().sources.find((source) => source.type === 'property')?.paths).toBe(
    '../props/checks.sva',
  );
});
