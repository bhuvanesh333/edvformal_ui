import '@angular/compiler';
import { provideZonelessChangeDetection, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { BrowserTestingModule, platformBrowserTesting } from '@angular/platform-browser/testing';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { ParallelResultsSummary } from '@core/domain/models';
import { SERVICE_CONTAINER, TOKENS } from '@core/di/providers';
import { ok, type Result } from '@core/result/Result';
import { Container } from '@infra/container/Container';
import type { WorkspaceWatchEvent } from '@core/domain/models';
import { ProjectFilesStateService } from '@features/project-files/project-files-state.service';
import { RunStateService } from '@features/run-log/run-state.service';
import { WorkspaceStateService } from '@features/workspace/workspace-state.service';
import { PropertiesStateService } from './properties-state.service';

TestBed.initTestEnvironment(BrowserTestingModule, platformBrowserTesting());
afterEach(() => TestBed.resetTestingModule());
const summary: ParallelResultsSummary = {
  available: true,
  running: false,
  results: [
    {
      name: 'top.sva.safe',
      kind: 'assert',
      status: 'PASS',
      depth: 10,
      depthBounded: false,
      elapsedSeconds: 1,
      detail: '',
    },
    {
      name: 'top.sva.fail',
      kind: 'assert',
      status: 'FAIL',
      depth: 3,
      depthBounded: true,
      elapsedSeconds: 2,
      detail: '',
    },
  ],
  assumes: [{ name: 'stable_input', sourceFile: 'props/test.sv', line: 7 }],
};
function harness() {
  const watch = signal<WorkspaceWatchEvent | null>(null);
  const project = signal<{ id: string } | null>({ id: 'p1' });
  const getResults = vi.fn(async (_id: string): Promise<Result<ParallelResultsSummary>> => ok(summary));
  const container = new Container().registerValue(TOKENS.ParallelResults, { getResults });
  TestBed.configureTestingModule({
    providers: [
      provideZonelessChangeDetection(),
      { provide: SERVICE_CONTAINER, useValue: container },
      { provide: WorkspaceStateService, useValue: { project } },
      { provide: ProjectFilesStateService, useValue: { watch } },
      { provide: RunStateService, useValue: { status: signal({ state: 'completed' }) } },
    ],
  });
  const state = TestBed.inject(PropertiesStateService);
  TestBed.tick();
  return { state, project, getResults, watch };
}
describe('Angular property results', () => {
  it('keeps a group collapsed during result refresh and reconciles a selected result by its full name', async () => {
    const { state, getResults } = harness();
    await state.refresh();
    state.toggleGroup('top.sva');
    state.select(summary.results[1]!);
    const next = { ...summary, results: summary.results.map((row) => ({ ...row, depth: 8 })) };
    getResults.mockResolvedValue(ok(next));
    await state.refresh();
    expect(state.tableRows()).toHaveLength(1);
    expect(state.selected()?.name).toBe('top.sva.fail');
    expect(state.selected()?.depth).toBe(8);
    state.toggleGroup('top.sva');
    expect(state.tableRows()).toHaveLength(3);
  });
  it('filters assumptions by text independently of result status and leaves project counts unfiltered', async () => {
    const { state } = harness();
    await state.refresh();
    state.statusFilters.set(['falsified']);
    expect(state.rows().map((row) => row.name)).toEqual(['top.sva.fail']);
    state.tab.set('assume');
    state.query.set(' STABLE ');
    expect(state.assumes().map((row) => row.name)).toEqual(['stable_input']);
    expect(state.counts().proven).toBe(1);
    state.selectAssume(summary.assumes[0]!);
    state.select(summary.results[0]!);
    expect(state.selectedAssume()).toBeNull();
  });
  it('drops late project responses and clears both result and assumption selection on project switch', async () => {
    const { state, project, getResults } = harness();
    await state.refresh();
    state.selectAssume(summary.assumes[0]!);
    let resolve!: (value: Result<ParallelResultsSummary>) => void;
    getResults.mockImplementationOnce(() => new Promise((done) => (resolve = done)));
    const pending = state.refresh();
    const next = { ...summary, results: [], assumes: [] };
    getResults.mockResolvedValue(ok(next));
    project.set({ id: 'p2' });
    TestBed.tick();
    await Promise.resolve();
    resolve(ok(summary));
    await pending;
    expect(state.summary()).toEqual(next);
    expect(state.selected()).toBeNull();
    expect(state.selectedAssume()).toBeNull();
  });
  it('refreshes when summary files change but ignores unrelated file events', async () => {
    const { getResults, watch } = harness();
    await Promise.resolve();
    const count = getResults.mock.calls.length;
    watch.set({ type: 'changes', seq: 1, changes: [{ kind: 'modified', path: 'rtl/top.sv' }] });
    TestBed.tick();
    expect(getResults).toHaveBeenCalledTimes(count);
    watch.set({
      type: 'changes',
      seq: 2,
      changes: [{ kind: 'modified', path: 'run/work/results/summary.json' }],
    });
    TestBed.tick();
    expect(getResults).toHaveBeenCalledTimes(count + 1);
  });
  it('shows unexpected adapter failures without leaving refresh stuck', async () => {
    const { state, getResults } = harness();
    await state.refresh();
    getResults.mockRejectedValue(new Error('Results unavailable'));
    await state.refresh();
    expect(state.error()).toBe('Results unavailable');
    expect(state.loading()).toBe(false);
  });
});
