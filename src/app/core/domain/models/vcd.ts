/**
 * VCD engine data contract.
 *
 * Ported from `Edva_ui`'s `ElectronVcdApi`, which fronted a native C++ engine
 * over IPC. The shapes are kept identical so a server-side engine can be
 * dropped in later without touching the viewer, and so saved RC files stay
 * compatible between the two applications.
 *
 * Times are decimal **strings** rather than numbers throughout. A VCD's time
 * axis routinely exceeds 2^53 ticks at femtosecond timescales, so the viewer's
 * arithmetic is `bigint` and the wire format is a string — JSON cannot carry
 * either a bigint or a lossless 64-bit integer.
 */

export interface VcdSession {
  readonly sessionId: number;
  /** Timescale as written in the file, e.g. `1ps`. */
  readonly timescale: string;
  readonly minTime: string;
  readonly maxTime: string;
  readonly signalCount: number;
}

export interface VcdSignal {
  readonly id: number;
  readonly name: string;
  /** Dot-joined scope path, empty for a top-level signal. */
  readonly scope: string;
  readonly width: number;
  /** VCD variable type: `wire`, `reg`, `integer`, … */
  readonly type: string;
}

export interface VcdRangeRequest {
  readonly sessionId: number;
  readonly signalIds: readonly number[];
  readonly start: string;
  readonly end: string;
  /** Target column count; the engine decimates to at most this many changes. */
  readonly pixelWidth: number;
}

/** `signalId` → ordered `[time, value]` pairs. */
export type VcdRangeResult = Readonly<Record<string, ReadonlyArray<readonly [string, string]>>>;

export type VcdTransitionSearchMode = 'transition' | 'rising' | 'falling' | 'value';

export interface VcdTransitionSearchRequest {
  readonly sessionId: number;
  readonly signalIds: readonly number[];
  readonly from: string;
  readonly direction: -1 | 1;
  readonly mode: VcdTransitionSearchMode;
  readonly value?: string;
}

export interface VcdTransitionSearchResult {
  readonly signalId: number;
  readonly time: string;
  readonly value: string;
}

export type VcdComparisonOperator = 'equal' | 'not-equal' | 'xor';
export type VcdComparisonUnknownPolicy = 'strict' | 'wildcard' | 'propagate';

export interface VcdComparisonRequest {
  readonly leftSessionId: number;
  readonly leftSignalId: number;
  readonly rightSessionId: number;
  readonly rightSignalId: number;
  readonly start: string;
  readonly end: string;
  readonly pixelWidth: number;
  readonly operation: VcdComparisonOperator;
  readonly unknownPolicy: VcdComparisonUnknownPolicy;
  /** Reference-signal shift, in primary-session ticks. */
  readonly rightOffset: number;
  /** Binary mask; zero bits are excluded from equality and statistics. */
  readonly mask?: string;
}

export interface VcdComparisonSummary {
  readonly comparedTicks: string;
  readonly mismatchTicks: string;
  readonly unknownTicks: string;
  readonly mismatchIntervals: number;
  readonly firstMismatch: string | null;
  readonly lastMismatch: string | null;
  readonly perBitMismatchTicks: readonly string[];
}

export interface VcdComparisonResult {
  readonly transitions: ReadonlyArray<readonly [string, string]>;
  readonly summary: VcdComparisonSummary;
}

/** Progress while indexing a file, 0..100. */
export type VcdOpenProgress = (percent: number) => void;

export const EMPTY_COMPARISON_SUMMARY: VcdComparisonSummary = {
  comparedTicks: '0',
  mismatchTicks: '0',
  unknownTicks: '0',
  mismatchIntervals: 0,
  firstMismatch: null,
  lastMismatch: null,
  perBitMismatchTicks: [],
};

/** `scope.name`, or just `name` at the top level. */
export const qualifiedSignalPath = (signal: VcdSignal): string =>
  signal.scope ? `${signal.scope}.${signal.name}` : signal.name;

export const isBusSignal = (signal: VcdSignal): boolean => signal.width > 1;
