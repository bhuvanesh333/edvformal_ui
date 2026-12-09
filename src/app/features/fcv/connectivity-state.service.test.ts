import '@angular/compiler';
import { provideZonelessChangeDetection } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { BrowserTestingModule, platformBrowserTesting } from '@angular/platform-browser/testing';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { SERVICE_CONTAINER, TOKENS } from '@core/di/providers';
import type { WorkspaceFilesPort, WorkspaceWatchListener } from '@core/ports/WorkspaceFilesPort';
import { ok, type Result } from '@core/result/Result';
import { Container } from '@infra/container/Container';
import { ConnectivityStateService } from './connectivity-state.service';
TestBed.initTestEnvironment(BrowserTestingModule, platformBrowserTesting());
beforeEach(() => vi.useFakeTimers());
afterEach(() => {
  TestBed.resetTestingModule();
  vi.useRealTimers();
});
function setup() {
  let listener!: WorkspaceWatchListener;
  const readFile = vi.fn(async () => ok('name,src,dest\noriginal,a,b\n'));
  const importFiles = vi.fn(async () => ok([]));
  const stop = vi.fn();
  const watch = vi.fn((_id: string, _path: string, callback: WorkspaceWatchListener) => {
    listener = callback;
    return stop;
  });
  const container = new Container().registerValue(TOKENS.WorkspaceFiles, {
    readFile,
    importFiles,
    watch,
  } as unknown as WorkspaceFilesPort);
  TestBed.configureTestingModule({
    providers: [provideZonelessChangeDetection(), { provide: SERVICE_CONTAINER, useValue: container }],
  });
  const state = TestBed.inject(ConnectivityStateService);
  TestBed.tick();
  return {
    state,
    readFile,
    importFiles,
    stop,
    change: () => listener({ type: 'resync' } as Parameters<WorkspaceWatchListener>[0]),
  };
}
it('refreshes a clean CSV on watch resync and same-project reconnect', async () => {
  const { state, readFile, change } = setup();
  await state.connect('p');
  readFile.mockResolvedValue(ok('name,src,dest\nexternal,c,d\n'));
  change();
  await Promise.resolve();
  expect(state.rows()[0].name).toBe('external');
  readFile.mockResolvedValue(ok('name,src,dest\nrevisit,e,f\n'));
  await state.connect('p');
  expect(state.rows()[0].name).toBe('revisit');
});
it('preserves local edits and pauses autosave until explicit conflict resolution', async () => {
  const { state, readFile, importFiles, change } = setup();
  await state.connect('p');
  state.update(state.rows()[0].id, 'name', 'draft');
  readFile.mockResolvedValue(ok('name,src,dest\nexternal,c,d\n'));
  change();
  TestBed.tick();
  await vi.advanceTimersByTimeAsync(1000);
  expect(state.rows()[0].name).toBe('draft');
  expect(state.externalChangePending()).toBe(true);
  expect(importFiles).not.toHaveBeenCalled();
  await state.save();
  expect(importFiles).not.toHaveBeenCalled();
  await state.refresh(true);
  expect(state.rows()[0].name).toBe('external');
  expect(state.dirty()).toBe(false);
  expect(state.externalChangePending()).toBe(false);
});
it('does not replace edits made while a refresh is in flight', async () => {
  const { state, readFile } = setup();
  await state.connect('p');
  let finish!: (value: Result<string>) => void;
  readFile.mockImplementationOnce(() => new Promise((resolve) => (finish = resolve)));
  const pending = state.refresh();
  state.update(state.rows()[0].id, 'name', 'typed');
  finish(ok('name,src,dest\nexternal,c,d\n'));
  await pending;
  expect(state.rows()[0].name).toBe('typed');
  expect(state.externalChangePending()).toBe(true);
});
it('keeps edits made during a save dirty and ignores old-project reads', async () => {
  const { state, readFile, importFiles, stop } = setup();
  await state.connect('p');
  state.update(state.rows()[0].id, 'name', 'first');
  let finish!: (value: Result<never[]>) => void;
  importFiles.mockImplementationOnce(() => new Promise((resolve) => (finish = resolve)));
  const saving = state.save();
  state.update(state.rows()[0].id, 'name', 'second');
  finish(ok([]));
  await saving;
  expect(state.dirty()).toBe(true);
  let finishRead!: (value: Result<string>) => void;
  readFile.mockImplementationOnce(() => new Promise((resolve) => (finishRead = resolve)));
  const pending = state.refresh(true);
  await state.connect('new');
  finishRead(ok('name,src,dest\nobsolete,c,d\n'));
  await pending;
  expect(state.rows()[0].name).toBe('original');
  expect(stop).toHaveBeenCalledOnce();
});
