import '@angular/compiler';
import { createEnvironmentInjector, runInInjectionContext, type EnvironmentInjector } from '@angular/core';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { Container } from '@infra/container/Container';
import { SERVICE_CONTAINER, TOKENS } from '@core/di/providers';
import type { WorkspaceRepository } from '@core/ports';
import { ok } from '@core/result/Result';
import { SEED_WORKSPACES } from '@infra/adapters/mock/seed/workspaceSeed';
import { WorkspaceStateService } from './workspace-state.service';
const injectors: EnvironmentInjector[] = [];
afterEach(() => {
  for (const injector of injectors.splice(0)) injector.destroy();
});
function setup(repository: Partial<WorkspaceRepository>) {
  const container = new Container().registerValue(
    TOKENS.WorkspaceRepository,
    repository as WorkspaceRepository,
  );
  const injector = createEnvironmentInjector(
    [{ provide: SERVICE_CONTAINER, useValue: container }],
    null as unknown as EnvironmentInjector,
  );
  injectors.push(injector);
  return runInInjectionContext(injector, () => new WorkspaceStateService());
}
describe('Angular workspace state', () => {
  it('does not reopen a workspace after the user closes it during loading', async () => {
    let resolve!: (result: ReturnType<typeof ok<(typeof SEED_WORKSPACES)[0]>>) => void;
    const state = setup({
      openByPath: () => new Promise((done) => (resolve = done)),
      listProjects: vi.fn(async () => ok([])),
    });
    const opening = state.openByPath('/slow');
    state.closeWorkspace();
    resolve(ok(SEED_WORKSPACES[0]!));
    await opening;
    expect(state.workspace()).toBeNull();
    expect(state.bootStage()).toBe('launcher');
    expect(state.loading()).toBe(false);
  });
  it('archives only projects in the current workspace and clears an active deleted project', async () => {
    const workspace = SEED_WORKSPACES[0]!;
    const project = {
      id: 'p',
      name: 'demo',
      directoryName: 'demo',
      slug: 'demo',
      description: null,
      status: 'active' as const,
      topModule: null,
      path: '/demo',
      workspaceId: workspace.id,
      updatedAt: '',
      sizeBytes: 0,
    };
    const deleteProject = vi.fn(async () => ok(undefined));
    const state = setup({
      openByPath: async () => ok(workspace),
      listProjects: async () => ok([project]),
      deleteProject,
    });
    await state.openByPath(workspace.path);
    state.selectProject(project);
    const other = await state.deleteProject({ ...project, workspaceId: 'other' });
    expect(other.ok).toBe(false);
    expect(deleteProject).not.toHaveBeenCalled();
    expect((await state.deleteProject(project)).ok).toBe(true);
    expect(deleteProject).toHaveBeenCalledWith('p');
    expect(state.projects()).toEqual([]);
    expect(state.project()).toBeNull();
  });
  it('reports unexpected transport failures without leaving the loading state stuck', async () => {
    const state = setup({
      listRecent: async () => {
        throw new Error('offline');
      },
    });
    const result = await state.loadRecent();
    expect(result.ok).toBe(false);
    expect(state.error()?.message).toBe('offline');
    expect(state.loading()).toBe(false);
  });
});
