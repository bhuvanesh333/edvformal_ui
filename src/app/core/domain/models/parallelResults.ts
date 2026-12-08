/**
 * `edv-parallel`'s own report (`run/<sby-stem>_parallel/summary.json`), read
 * back — a distinct shape from the legacy `FormalProperty`, since the two
 * data sources don't overlap: no engine/job breakdown, no instance/module
 * grouping, no trace-reduction tags, and `kind` is only ever "assert" or
 * "cover" (assumes are never checked properties, so they're never in here —
 * see `ParallelAssume` instead).
 */

export type ParallelPropertyKind = 'assert' | 'cover';
/** `RUNNING` only ever comes from a *live* `summary.json` — the TCL flow
 * rewrites it about once a second while the run is in flight, with a row for
 * every property the solver hasn't resolved yet. It's a "still working on
 * this" placeholder, never a verdict. */
export type ParallelPropertyRawStatus = 'PASS' | 'FAIL' | 'RUNNING';

/** Which of FCV's three modes produced a result set — `check`'s connectivity
 * rules only ever have their own declared values; `extraction` also has what
 * was actually found in the RTL for the timing fields, to compare against;
 * `extract_only` (`extraction` with `-extract_only`) only ever has the
 * extracted facts themselves — there's no declared value to compare them
 * against, and no pass/fail verdict either. */
export type ParallelFcvMode = 'check' | 'extraction' | 'extract_only';

/** The connectivity rule (`run/connectivity_rules.csv`) a property was
 * generated from. `delay`/`enableDelay`/`enableHold`/`offsetDelay` are the
 * rule's own declared ("expected") values in both FCV modes; the `actual*`
 * counterparts are only ever populated in `extraction` mode. */
export interface ParallelFcvRuleDetail {
  readonly src?: string;
  readonly dest?: string;
  readonly enable?: string;
  readonly delay?: string;
  readonly enableDelay?: string;
  readonly enableHold?: string;
  readonly offsetDelay?: string;
  readonly actualEnable?: string;
  readonly actualDelay?: string;
  readonly actualEnableDelay?: string;
  readonly actualEnableHold?: string;
  readonly actualOffsetDelay?: string;
}

export interface ParallelPropertyResult {
  readonly name: string;
  readonly kind: ParallelPropertyKind;
  readonly status: ParallelPropertyRawStatus;
  /** For a `RUNNING` row, how deep the solver has gotten so far — 0 until it
   * has written its first step at all. */
  readonly depth: number;
  readonly depthBounded: boolean;
  readonly elapsedSeconds: number;
  readonly detail: string;
  /** Source line the SVA statement starts on, parsed from `edv-parallel`'s label. */
  readonly line?: number;
  /** The solver `edv-parallel` ran with (e.g. "bitwuzla") — one per run, not per property. */
  readonly engine?: string;
  /** Trace file, project-root-relative — only present for falsified asserts and reachable covers. */
  readonly traceVcd?: string;
  /** Design source file the property was found in, project-root-relative. */
  readonly sourceFile?: string;
  /** The property's own SVA text, read back from source. */
  readonly definition?: string;
  /** Set only for an FCV project's results. */
  readonly fcv?: ParallelFcvRuleDetail;
  /** The depth this property's proof is budgeted to reach — carried by a
   * live `RUNNING` row, where `depth` is counting up towards it. */
  readonly maxDepth?: number;
}

/** An assume property, found and located directly in source — `edv-parallel`
 * never reports these at all, so there's no status/depth/engine to show,
 * only where it lives. */
export interface ParallelAssume {
  readonly name: string;
  readonly sourceFile: string;
  readonly line: number;
  readonly definition?: string;
}

export interface ParallelResultsSummary {
  /** False when no `edv-parallel` run has produced a `summary.json` yet. */
  readonly available: boolean;
  /** True while this summary is a live snapshot of a run still in progress —
   * some `results` are `RUNNING` placeholders and every field can still
   * change under the table. Only the TCL flow reports it (it's the only one
   * that writes `summary.json` incrementally). */
  readonly running: boolean;
  readonly topModule?: string;
  readonly solver?: string;
  readonly totalElapsedSeconds?: number;
  readonly results: readonly ParallelPropertyResult[];
  /** Assumes, parsed from source — never from the report. */
  readonly assumes: readonly ParallelAssume[];
  /** Set only for an FCV project's results — which of the two FCV modes
   * produced them, so the table/detail pane know which columns apply. */
  readonly fcvMode?: ParallelFcvMode;
}

/** The four verdicts the properties table actually distinguishes, plus the
 * one non-verdict a live row shows while the run is still working on it. */
export type ParallelDisplayStatus = 'proven' | 'falsified' | 'reachable' | 'unreachable' | 'running';

/**
 * Maps a raw `(kind, status)` pair to what the table shows — and whether a
 * depth number belongs next to it. Falsified and reachable are the two
 * "here's how deep it had to search" verdicts; proven and unreachable are
 * unconditional, so a depth next to them would just be noise.
 *
 * A live `RUNNING` row short-circuits all of that — it has no verdict yet,
 * and the depth next to it is progress towards `maxDepth` rather than a
 * resolution depth.
 *
 * `inconclusive` (a timeout/error/unknown outcome) isn't handled yet — every
 * *finished* result either flow reports today is a definite PASS or FAIL.
 */
export function parallelDisplayStatus(
  result: Pick<ParallelPropertyResult, 'kind' | 'status'>,
): ParallelDisplayStatus {
  if (result.status === 'RUNNING') return 'running';
  if (result.kind === 'assert') return result.status === 'PASS' ? 'proven' : 'falsified';
  return result.status === 'PASS' ? 'reachable' : 'unreachable';
}

export function parallelStatusShowsDepth(status: ParallelDisplayStatus): boolean {
  return status === 'falsified' || status === 'reachable' || status === 'running';
}
