import '@angular/compiler';
import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { BrowserTestingModule, platformBrowserTesting } from '@angular/platform-browser/testing';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { SERVICE_CONTAINER, TOKENS } from '@core/di/providers';
import { ok, err, domainError } from '@core/result/Result';
import { Container } from '@infra/container/Container';
import { WorkspaceStateService } from '@features/workspace/workspace-state.service';
import { NewProjectStateService } from './new-project-state.service';
import { readZipSourceTexts } from './readZipSourceTexts';
vi.mock('./readZipSourceTexts', () => ({
  readZipSourceTexts: vi.fn(async () => [{ path: 'rtl/top.sv', text: 'module zip_top; endmodule' }]),
}));
TestBed.initTestEnvironment(BrowserTestingModule, platformBrowserTesting());
afterEach(() => {
  TestBed.resetTestingModule();
  vi.clearAllMocks();
});
const project = {
  id: 'p',
  name: 'my_project',
  directoryName: 'my_project',
  slug: 'my_project',
  description: null,
  status: 'draft' as const,
  topModule: 'top',
  path: '/work/my_project',
  workspaceId: 'w',
  updatedAt: '',
  sizeBytes: 0,
};
function harness() {
  const workspace = signal<{ id: string; path: string } | null>({ id: 'w', path: '/work' });
  const createProject = vi.fn(async () => ok(project));
  const importFiles = vi.fn(async () => ok([]));
  TestBed.configureTestingModule({
    providers: [
      {
        provide: SERVICE_CONTAINER,
        useValue: new Container().registerValue(TOKENS.WorkspaceFiles, { importFiles } as never),
      },
      { provide: WorkspaceStateService, useValue: { workspace, createProject } },
    ],
  });
  const state = TestBed.inject(NewProjectStateService);
  TestBed.tick();
  state.name.set('my project');
  return { state, workspace, createProject, importFiles };
}
function source(name: string, text: string): File {
  return { name, size: text.length, lastModified: 1, text: async () => text } as File;
}
describe('new project wizard', () => {
  it('reports a missing workspace instead of silently doing nothing', async () => {
    const { state, workspace, createProject } = harness();
    workspace.set(null);
    expect(await state.create()).toBeNull();
    expect(createProject).not.toHaveBeenCalled();
    expect(state.error()).toBe('No workspace is open — cannot create a project.');
  });
  it('scans HDL and ZIP sources, ignores comments and resolves the first declaration path', async () => {
    const { state } = harness();
    state.addFiles([
      source('top.sv', '// module false_name;\nmodule top; endmodule\nmodule second; endmodule'),
      source('design.zip', ''),
    ]);
    await vi.waitFor(() => expect(state.scanProgress()).toBeNull());
    expect(state.candidates().map((item) => item.name)).toEqual(['second', 'top', 'zip_top']);
    state.topModule.set('zip_top');
    expect(state.topModulePath()).toBe('rtl/top.sv');
    state.removeFile(1);
    await vi.waitFor(() => expect(state.scanProgress()).toBeNull());
    expect(state.topModulePath()).toBeNull();
    expect(readZipSourceTexts).toHaveBeenCalledTimes(1);
  });
  it('does not let a slower scan repopulate removed sources', async () => {
    const { state } = harness();
    let resolve!: (text: string) => void;
    state.addFiles([
      {
        name: 'old.sv',
        size: 1,
        lastModified: 0,
        text: () => new Promise<string>((done) => (resolve = done)),
      } as File,
    ]);
    state.removeFile(0);
    resolve('module old; endmodule');
    await Promise.resolve();
    await Promise.resolve();
    expect(state.candidates()).toEqual([]);
    expect(state.scanProgress()).toBeNull();
  });
  it('reports a scan error but permits manual top-module entry and upload', async () => {
    const { state } = harness();
    state.addFiles([
      {
        name: 'bad.sv',
        size: 1,
        lastModified: 0,
        text: async () => {
          throw new Error('read failed');
        },
      } as unknown as File,
    ]);
    await vi.waitFor(() => expect(state.scanProgress()).toBeNull());
    expect(state.scanError()).toContain('bad.sv');
    state.topModule.set('manual');
    expect(await state.create()).toEqual(project);
  });
  it('validates identifiers and normalizes spaces before creation and imports into design', async () => {
    const { state, createProject, importFiles } = harness();
    state.name.set('bad-name');
    expect(await state.create()).toBeNull();
    expect(createProject).not.toHaveBeenCalled();
    state.name.set('my project');
    state.topModule.set('top');
    const file = source('top.sv', 'module top; endmodule');
    state.addFiles([file]);
    await state.create();
    expect(createProject).toHaveBeenCalledWith({ name: 'my_project', topModule: 'top' });
    expect(importFiles).toHaveBeenCalledWith('p', 'design', [file]);
  });
  it('retries a failed upload against the already-created project without creating a duplicate', async () => {
    const { state, createProject, importFiles } = harness();
    state.addFiles([source('top.sv', 'module top; endmodule')]);
    importFiles.mockResolvedValueOnce(err(domainError('UNKNOWN', 'Upload rejected')) as never);
    expect(await state.create()).toBeNull();
    expect(state.pendingProject()).toEqual(project);
    expect(state.error()).toContain('source upload failed');
    expect(await state.create()).toEqual(project);
    expect(createProject).toHaveBeenCalledTimes(1);
    expect(importFiles).toHaveBeenCalledTimes(2);
  });
  it('prevents double submission and discards a project result when its workspace has changed', async () => {
    const { state, workspace, createProject } = harness();
    let resolve!: (value: ReturnType<typeof ok<typeof project>>) => void;
    createProject.mockImplementationOnce(() => new Promise((done) => (resolve = done)));
    const pending = state.create();
    expect(await state.create()).toBeNull();
    workspace.set({ id: 'other', path: '/other' });
    TestBed.tick();
    resolve(ok(project));
    expect(await pending).toBeNull();
    expect(state.pendingProject()).toBeNull();
    expect(state.name()).toBe('');
  });
});
