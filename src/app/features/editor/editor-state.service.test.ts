import '@angular/compiler';
import { createEnvironmentInjector, runInInjectionContext, type EnvironmentInjector } from '@angular/core';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { Container } from '@infra/container/Container';
import { SERVICE_CONTAINER, TOKENS } from '@core/di/providers';
import type { WorkspaceFilesPort } from '@core/ports';
import { ok } from '@core/result/Result';
import { EditorStateService } from './editor-state.service';

const injectors: EnvironmentInjector[] = [];
afterEach(() => {
  for (const injector of injectors.splice(0)) injector.destroy();
});
function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((done) => (resolve = done));
  return { promise, resolve };
}
function setup(overrides: Partial<WorkspaceFilesPort> = {}) {
  const port = {
    readFile: vi.fn(async () => ok('original')),
    writeFile: vi.fn(async (_id: string, _path: string, content: string) => ok(content)),
    ...overrides,
  };
  const container = new Container().registerValue(
    TOKENS.WorkspaceFiles,
    port as unknown as WorkspaceFilesPort,
  );
  const injector = createEnvironmentInjector(
    [{ provide: SERVICE_CONTAINER, useValue: container }],
    null as unknown as EnvironmentInjector,
  );
  injectors.push(injector);
  return {
    state: runInInjectionContext(injector, () => new EditorStateService()),
    port,
  };
}
describe('Angular editor state', () => {
  it('keeps edits made while a save is in flight dirty', async () => {
    const pending = deferred<ReturnType<typeof ok<string>>>();
    const { state } = setup({ writeFile: () => pending.promise });
    await state.open('p', 'top.sv');
    state.updateContent('p', 'top.sv', 'first edit');
    const saving = state.save('p', 'top.sv');
    state.updateContent('p', 'top.sv', 'second edit');
    pending.resolve(ok('first edit'));
    await saving;
    expect(state.active()?.content).toBe('second edit');
    expect(state.active()?.savedContent).toBe('first edit');
    expect(state.dirtyDocuments()).toHaveLength(1);
  });
  it('serializes three simultaneous saves', async () => {
    const pending = deferred<ReturnType<typeof ok<string>>>();
    let calls = 0;
    const write = vi.fn(async (_id: string, _path: string, text: string) => {
      calls++;
      return calls === 1 ? pending.promise : ok(text);
    });
    const { state } = setup({ writeFile: write });
    await state.open('p', 'top.sv');
    state.updateContent('p', 'top.sv', 'one');
    const first = state.save('p', 'top.sv');
    state.updateContent('p', 'top.sv', 'two');
    const second = state.save('p', 'top.sv');
    const third = state.save('p', 'top.sv');
    expect(write).toHaveBeenCalledTimes(1);
    pending.resolve(ok('one'));
    await Promise.all([first, second, third]);
    expect(write.mock.calls.map((args) => args[2])).toEqual(['one', 'two', 'two']);
    expect(state.dirtyDocuments()).toHaveLength(0);
  });
  it('retains the most recently requested file as active when reads finish out of order', async () => {
    const slow = deferred<ReturnType<typeof ok<string>>>();
    const { state } = setup({
      readFile: async (_p, path) => (path === 'slow.sv' ? slow.promise : ok('fast')),
    });
    const first = state.open('p', 'slow.sv');
    await state.open('p', 'fast.sv');
    slow.resolve(ok('slow'));
    await first;
    expect(state.active()?.path).toBe('fast.sv');
    expect(state.documents()).toHaveLength(2);
  });
  it('deduplicates concurrent reads of the same file', async () => {
    const pending = deferred<ReturnType<typeof ok<string>>>();
    const read = vi.fn(() => pending.promise);
    const { state } = setup({ readFile: read });
    const first = state.open('p', 'top.sv');
    const second = state.open('p', 'top.sv');
    pending.resolve(ok('source'));
    await Promise.all([first, second]);
    expect(read).toHaveBeenCalledTimes(1);
    expect(state.documents()).toHaveLength(1);
  });
  it('requires an explicit discard before closing an edited file', async () => {
    const { state } = setup();
    await state.open('p', 'top.sv');
    state.updateContent('p', 'top.sv', 'changed');
    expect(state.close('p', 'top.sv').ok).toBe(false);
    expect(state.documents()).toHaveLength(1);
    expect(state.close('p', 'top.sv', true).ok).toBe(true);
    expect(state.documents()).toHaveLength(0);
  });
  it('keeps files with the same relative path isolated by project', async () => {
    const { state } = setup();
    await state.open('one', 'top.sv');
    state.updateContent('one', 'top.sv', 'modified');
    await state.open('two', 'top.sv');
    expect(state.active()?.content).toBe('original');
    expect(state.documents()).toHaveLength(2);
    expect(state.dirtyDocuments()[0]?.projectId).toBe('one');
  });
  it('does not apply an old save response to a closed and reopened document', async () => {
    const pending = deferred<ReturnType<typeof ok<string>>>();
    let reads = 0;
    const { state } = setup({
      readFile: async () => ok(++reads === 1 ? 'original' : 'reopened'),
      writeFile: () => pending.promise,
    });
    await state.open('p', 'top.sv');
    state.updateContent('p', 'top.sv', 'old edit');
    const saving = state.save('p', 'top.sv');
    state.close('p', 'top.sv', true);
    await state.open('p', 'top.sv');
    pending.resolve(ok('old edit'));
    await saving;
    expect(state.active()?.content).toBe('reopened');
    expect(state.active()?.savedContent).toBe('reopened');
  });
  it('refreshes clean external changes while preserving unsaved local edits', async () => {
    let content = 'original';
    const { state } = setup({ readFile: async () => ok(content) });
    await state.open('p', 'top.sv');
    content = 'external';
    await state.refreshUnedited('p', 'top.sv');
    expect(state.active()?.content).toBe('external');
    state.updateContent('p', 'top.sv', 'local');
    content = 'new external';
    await state.refreshUnedited('p', 'top.sv');
    expect(state.active()?.content).toBe('local');
    expect(state.active()?.savedContent).toBe('external');
  });
  it('closeMany closes the given documents and falls back to a neighbour', async () => {
    const { state } = setup();
    for (const path of ['a.sv', 'b.sv', 'c.sv']) await state.open('p', path);
    expect(state.active()?.path).toBe('c.sv');
    state.closeMany('p', ['b.sv', 'c.sv']);
    expect(state.documents().map((d) => d.path)).toEqual(['a.sv']);
    expect(state.active()?.path).toBe('a.sv');
    state.closeMany('p', ['a.sv']);
    expect(state.active()).toBeNull();
  });
  it('swapDocuments exchanges tab order without changing the active file', async () => {
    const { state } = setup();
    for (const path of ['a.sv', 'b.sv', 'c.sv']) await state.open('p', path);
    state.swapDocuments('p', 'a.sv', 'c.sv');
    expect(state.documents().map((d) => d.path)).toEqual(['c.sv', 'b.sv', 'a.sv']);
    expect(state.active()?.path).toBe('c.sv');
    state.swapDocuments('p', 'a.sv', 'missing.sv');
    state.swapDocuments('p', 'a.sv', 'a.sv');
    expect(state.documents().map((d) => d.path)).toEqual(['c.sv', 'b.sv', 'a.sv']);
  });
});
