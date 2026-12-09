import '@angular/compiler';
import {
  createEnvironmentInjector,
  runInInjectionContext,
  signal,
  type EnvironmentInjector,
} from '@angular/core';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { SERVICE_CONTAINER, TOKENS } from '@core/di/providers';
import type { ProjectSummary, SourceFile } from '@core/domain/models';
import type { ProjectRepository, SbyRepository, WorkspaceFilesPort } from '@core/ports';
import { domainError, err, ok, type Result } from '@core/result/Result';
import { Container } from '@infra/container/Container';
import { WorkspaceStateService } from '@features/workspace/workspace-state.service';
import { SbyStateService } from './sby-state.service';

const injectors: EnvironmentInjector[] = [];
afterEach(() => injectors.splice(0).forEach((injector) => injector.destroy()));

function setup() {
  const project = signal<ProjectSummary | null>(null);
  const writeSby = vi.fn(async (_path: string, _text: string): Promise<Result<void>> => ok(undefined));
  const run = vi.fn(async () => ok(undefined));
  const listSourceFiles = vi.fn(async () =>
    ok([
      { path: 'rtl/top.sv', isTop: true, kind: 'sv' },
      { path: 'props/checks.sva', isTop: false, kind: 'sva' },
    ] as SourceFile[]),
  );
  const listDirectory = vi.fn(async (_id: string, path: string) =>
    ok({
      path,
      entries:
        path === ''
          ? [
              { name: 'top.sv', path: 'top.sv', isDirectory: false },
              { name: 'run', path: 'run', isDirectory: true },
            ]
          : [],
      truncated: false,
    }),
  );
  const container = new Container()
    .registerValue(TOKENS.SbyRepository, { writeSby, run } as unknown as SbyRepository)
    .registerValue(TOKENS.ProjectRepository, {
      listSourceFiles,
      getCurrent: async () => ok({ topModule: 'top' }),
    } as unknown as ProjectRepository)
    .registerValue(TOKENS.WorkspaceFiles, { listDirectory } as unknown as WorkspaceFilesPort);
  const injector = createEnvironmentInjector(
    [
      { provide: SERVICE_CONTAINER, useValue: container },
      { provide: WorkspaceStateService, useValue: { project } },
    ],
    null as unknown as EnvironmentInjector,
  );
  injectors.push(injector);
  return {
    state: runInInjectionContext(injector, () => new SbyStateService()),
    project,
    writeSby,
    run,
    listSourceFiles,
    listDirectory,
  };
}

describe('SBY generator state', () => {
  it('keeps tool/solver choices compatible and retains the last engine', () => {
    const { state } = setup();
    const first = state.config().engines[0]!;
    state.engineTool(first.id, 'abc');
    expect(state.config().engines[0]).toMatchObject({ tool: 'abc', solver: 'pdr' });
    state.removeEngine(first.id);
    expect(state.config().engines).toHaveLength(1);
    state.addEngine();
    state.removeEngine(first.id);
    expect(state.config().engines).toHaveLength(1);
    expect(state.config().engines[0]).toMatchObject({ tool: 'smtbmc', solver: 'z3' });
  });

  it('imports project files, preserves SVA staging, and generates and runs the validated config', async () => {
    const { state, writeSby, run } = setup();
    expect(await state.save()).toBe(false);
    expect(writeSby).not.toHaveBeenCalled();
    expect(await state.importProject()).toBe(true);
    expect(state.config().files.map((file) => file.path)).toEqual(['rtl/top.sv', 'props/checks.sva']);
    expect(state.config().slangFiles).toBe('rtl/top.sv');
    expect(state.validation().isValid).toBe(true);
    expect(state.text()).toContain('read_slang top.sv');
    expect(state.text()).toContain('prep -top top');
    expect(await state.save()).toBe(true);
    expect(writeSby).toHaveBeenCalledWith('verify.sby', state.text());
    expect(await state.save(true)).toBe(true);
    expect(run).toHaveBeenCalledWith(state.config());
  });

  it('uses the active workspace sources instead of legacy demo files', async () => {
    const h = setup();
    h.project.set({ id: 'active', topModule: 'top' } as ProjectSummary);
    expect(await h.state.importProject()).toBe(true);
    expect(h.listSourceFiles).not.toHaveBeenCalled();
    expect(h.listDirectory).toHaveBeenCalledTimes(1);
    expect(h.state.config().files[0]).toMatchObject({ path: 'top.sv', isTop: true });
  });

  it('does not overwrite edits made during an import', async () => {
    const h = setup();
    let resolve!: (value: Awaited<ReturnType<typeof h.listSourceFiles>>) => void;
    h.listSourceFiles.mockImplementationOnce(
      () =>
        new Promise((finish) => {
          resolve = finish;
        }),
    );
    const importing = h.state.importProject();
    h.state.field('topModule', 'edited');
    resolve(ok([]));
    expect(await importing).toBe(false);
    expect(h.state.config().topModule).toBe('edited');
  });

  it('shows persistence failures and resets the complete draft without resetting collapse choices', async () => {
    const h = setup();
    await h.state.importProject();
    h.writeSby.mockResolvedValueOnce(err(domainError('TRANSPORT_FAILED', 'Cannot write configuration')));
    expect(await h.state.save()).toBe(false);
    expect(h.state.error()).toBe('Cannot write configuration');
    h.state.addOverride();
    h.state.toggle('script', false);
    h.state.reset();
    expect(h.state.config().files).toEqual([]);
    expect(h.state.config().overrides).toEqual([]);
    expect(h.state.error()).toBe('');
    expect(h.state.collapsed()).toContain('script');
  });
});
