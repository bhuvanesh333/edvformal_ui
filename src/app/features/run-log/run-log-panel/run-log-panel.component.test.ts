import '@angular/compiler';
import { provideZonelessChangeDetection, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { BrowserTestingModule, platformBrowserTesting } from '@angular/platform-browser/testing';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { SERVICE_CONTAINER, TOKENS } from '@core/di/providers';
import type { RunPort, RunStatus, WorkspaceFilesPort, WorkspaceWatchListener } from '@core/ports';
import type { ProjectSummary } from '@core/domain/models';
import { ok } from '@core/result/Result';
import { Container } from '@infra/container/Container';
import { ShellStateService } from '@features/shell/shell-state.service';
import { WorkspaceStateService } from '@features/workspace/workspace-state.service';
import { RunStateService } from '../run-state.service';
import { RunLogPanelComponent } from './run-log-panel.component';

TestBed.initTestEnvironment(BrowserTestingModule, platformBrowserTesting());
beforeEach(() => vi.useFakeTimers());
afterEach(() => {
  TestBed.resetTestingModule();
  vi.useRealTimers();
});

function harness() {
  const project = signal({ id: 'p' } as ProjectSummary);
  const status = signal<RunStatus>({ state: 'failed', logTail: ['ERROR failed'] });
  const getTclReport = vi.fn(async (_id: string) => ok({ available: true, lines: ['Report loaded'] }));
  const stop = vi.fn();
  let listener!: WorkspaceWatchListener;
  const watch = vi.fn((_id: string, _path: string, callback: WorkspaceWatchListener) => {
    listener = callback;
    return stop;
  });
  const container = new Container()
    .registerValue(TOKENS.Run, { getTclReport } as unknown as RunPort)
    .registerValue(TOKENS.WorkspaceFiles, { watch } as unknown as WorkspaceFilesPort);
  TestBed.configureTestingModule({
    providers: [
      provideZonelessChangeDetection(),
      { provide: SERVICE_CONTAINER, useValue: container },
      { provide: WorkspaceStateService, useValue: { project } },
      { provide: RunStateService, useValue: { status } },
      { provide: ShellStateService, useValue: { logVisible: signal(true) } },
    ],
  });
  const panel = TestBed.runInInjectionContext(() => new RunLogPanelComponent());
  TestBed.tick();
  return {
    panel,
    project,
    status,
    getTclReport,
    stop,
    changed: (event: Parameters<WorkspaceWatchListener>[0]) => listener(event),
  };
}

describe('Run log report', () => {
  it('loads the report separately from errors and refreshes it on a file change', async () => {
    const h = harness();
    await vi.advanceTimersByTimeAsync(0);
    expect(h.panel.reportLines()[0]?.text).toBe('Report loaded');
    expect(h.panel.errorLines()[0]?.text).toBe('ERROR failed');
    h.getTclReport.mockResolvedValue(ok({ available: true, lines: ['WARNING report warning'] }));
    h.changed({
      type: 'changes',
      seq: 1,
      changes: [{ kind: 'modified', path: 'run/edvformal_report.log', isDirectory: false }],
    });
    await vi.advanceTimersByTimeAsync(0);
    expect(h.panel.reportLines()[0]?.level).toBe('warn');
    expect(h.panel.presentation().label).toBe('Failed');
  });

  it('polls during a run, stops afterward, and releases the file watch', async () => {
    const h = harness();
    await vi.advanceTimersByTimeAsync(0);
    h.status.set({ state: 'running', logTail: [] });
    TestBed.tick();
    await vi.advanceTimersByTimeAsync(4000);
    expect(h.getTclReport).toHaveBeenCalledTimes(4);
    h.status.set({ state: 'completed', logTail: [] });
    TestBed.tick();
    await vi.advanceTimersByTimeAsync(4000);
    expect(h.getTclReport).toHaveBeenCalledTimes(5);
    TestBed.resetTestingModule();
    expect(h.stop).toHaveBeenCalledOnce();
  });

  it('ignores a report response belonging to a previously selected project', async () => {
    const h = harness();
    await vi.advanceTimersByTimeAsync(0);
    let finish!: (value: Awaited<ReturnType<typeof h.getTclReport>>) => void;
    h.getTclReport.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          finish = resolve;
        }),
    );
    h.changed({
      type: 'changes',
      seq: 1,
      changes: [{ kind: 'modified', path: 'run/edvformal_report.log', isDirectory: false }],
    });
    h.project.set({ id: 'next' } as ProjectSummary);
    TestBed.tick();
    await vi.advanceTimersByTimeAsync(0);
    finish(ok({ available: true, lines: ['Old project report'] }));
    await vi.advanceTimersByTimeAsync(0);
    expect(h.panel.reportLines()[0]?.text).toBe('Report loaded');
  });
});
