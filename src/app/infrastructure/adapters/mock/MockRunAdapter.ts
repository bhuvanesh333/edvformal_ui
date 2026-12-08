import type { RunPort, RunStatus, RunStatusListener, TclRunReport, Unsubscribe } from '@core/ports';
import { conflict, domainError, err, notFound, ok, type Result } from '@core/result/Result';
import { simulate } from './latency';

const MOCK_RUN_DURATION_MS = 3000;

/** No push mechanism to hook into here, so the mock just polls its own map. */
const MOCK_WATCH_INTERVAL_MS = 250;

/** One run per project, kept in memory — mirrors the real server's `RunHub`. */
const RUNS = new Map<string, RunStatus & { timer?: ReturnType<typeof setTimeout> }>();

/** Only a completed TCL-flow run ever populates this — mirrors
 * `edvformal_report.log` only existing for that flow server-side. */
const REPORTS = new Map<string, readonly string[]>();

const EMPTY: RunStatus = { state: null, logTail: [] };
const EMPTY_REPORT: TclRunReport = { available: false, lines: [] };

export class MockRunAdapter implements RunPort {
  async getStatus(projectId: string): Promise<Result<RunStatus>> {
    return simulate(ok(RUNS.get(projectId) ?? EMPTY));
  }

  async start(projectId: string): Promise<Result<RunStatus>> {
    return this.startWith(projectId, 'edv-parallel -f run/project.sby', 'Starting edv-parallel…', false);
  }

  async startTcl(projectId: string): Promise<Result<RunStatus>> {
    return this.startWith(projectId, 'edvformal -f run/run.tcl', 'Starting edvformal…', true);
  }

  private async startWith(
    projectId: string,
    command: string,
    firstLogLine: string,
    isTclFlow: boolean,
  ): Promise<Result<RunStatus>> {
    const existing = RUNS.get(projectId);
    if (existing?.state === 'running') {
      return simulate(err(conflict('A run is already in progress for this project.')));
    }

    const status: RunStatus & { timer?: ReturnType<typeof setTimeout> } = {
      state: 'running',
      command,
      startedAt: new Date().toISOString(),
      logTail: [firstLogLine],
    };
    status.timer = setTimeout(() => {
      const current = RUNS.get(projectId);
      if (current?.state !== 'running') return;
      RUNS.set(projectId, {
        ...current,
        state: 'completed',
        finishedAt: new Date().toISOString(),
        exitCode: 0,
        logTail: [...current.logTail, 'DONE (PASS)'],
      });
      if (isTclFlow) {
        REPORTS.set(projectId, [
          '==================================================================',
          ' EdvFormal Verification Report',
          '==================================================================',
          `[${new Date().toLocaleTimeString()}] Status: DONE (PASS)`,
        ]);
      }
    }, MOCK_RUN_DURATION_MS);

    RUNS.set(projectId, status);
    return simulate(ok(status));
  }

  async getTclReport(projectId: string): Promise<Result<TclRunReport>> {
    const lines = REPORTS.get(projectId);
    return simulate(ok(lines ? { available: true, lines } : EMPTY_REPORT));
  }

  async stop(projectId: string): Promise<Result<RunStatus>> {
    const existing = RUNS.get(projectId);
    if (!existing) return simulate(err(notFound('No run found for this project.')));
    if (existing.state !== 'running') {
      return simulate(err(domainError('VALIDATION_FAILED', 'This run has already finished.')));
    }

    clearTimeout(existing.timer);
    const stopped: RunStatus = {
      ...existing,
      state: 'stopped',
      finishedAt: new Date().toISOString(),
      logTail: [...existing.logTail, 'Stopped by user'],
    };
    RUNS.set(projectId, stopped);
    return simulate(ok(stopped));
  }

  watchLog(projectId: string, listener: RunStatusListener): Unsubscribe {
    let last: RunStatus | undefined;
    const timer = setInterval(() => {
      const current = RUNS.get(projectId);
      if (!current || current === last) return;
      last = current;
      listener(current);
    }, MOCK_WATCH_INTERVAL_MS);

    return () => clearInterval(timer);
  }
}
