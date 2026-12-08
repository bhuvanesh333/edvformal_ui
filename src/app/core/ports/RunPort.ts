import type { Result } from '../result/Result';
import type { Unsubscribe } from './WorkspaceFilesPort';

export type RunState = 'running' | 'completed' | 'failed' | 'stopped';

export interface RunStatus {
  /** `null` means no run has ever been started for this project. */
  readonly state: RunState | null;
  readonly command?: string;
  readonly startedAt?: string;
  readonly finishedAt?: string;
  readonly exitCode?: number;
  readonly logTail: readonly string[];
}

export type RunStatusListener = (status: RunStatus) => void;

/** `edvformal_report.log`, for the Run Console's Report tab — only the TCL
 * flow (`startTcl`) writes this; `false` means it doesn't exist yet, same
 * "nothing to show" treatment `RunStatus.state === null` gets. */
export interface TclRunReport {
  readonly available: boolean;
  readonly lines: readonly string[];
}

/**
 * Port: a project's background run — `edv-parallel -f <sby>` (`start`) or the
 * separate `edvformal -f run/run.tcl` flow (`startTcl`).
 *
 * One run per project at a time, regardless of which flow started it — the
 * server rejects a second `start`/`startTcl` while either is active, and
 * `getStatus`/`stop`/`watchLog` all report on and act on whichever is
 * running, since both go through the same server-side slot. `getStatus` is a
 * plain snapshot poll; `watchLog` pushes the full status (including
 * `logTail`) over a socket every time it changes, so a log panel doesn't have
 * to poll a fast-moving run to stay current.
 */
export interface RunPort {
  getStatus(projectId: string): Promise<Result<RunStatus>>;
  start(projectId: string): Promise<Result<RunStatus>>;
  /** Starts the TCL-based flow (`edvformal -f run/run.tcl`) instead of the
   * `.sby` one — a separate endpoint server-side, since the command it runs
   * is entirely different, but the same one-run-per-project slot. */
  startTcl(projectId: string): Promise<Result<RunStatus>>;
  stop(projectId: string): Promise<Result<RunStatus>>;
  watchLog(projectId: string, listener: RunStatusListener): Unsubscribe;
  /** The TCL flow's own `edvformal_report.log` — the `.sby` flow has no
   * equivalent, so this only ever has content after a `startTcl` run. */
  getTclReport(projectId: string): Promise<Result<TclRunReport>>;
}
