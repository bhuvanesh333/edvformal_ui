import type {
  VcdComparisonRequest,
  VcdComparisonResult,
  VcdRangeRequest,
  VcdRangeResult,
  VcdSession,
  VcdSignal,
  VcdTransitionSearchRequest,
  VcdTransitionSearchResult,
} from '../domain/models/vcd';
import type { Result } from '../result/Result';

/**
 * Port: the VCD engine.
 *
 * Implemented in the browser by `BrowserVcdEngine` (a TypeScript parser in a
 * Web Worker) and, once edvformal_server exposes one, by an HTTP adapter.
 * Method-for-method the same surface the Angular app drove over Electron IPC.
 */
export interface VcdEnginePort {
  /** Parse and index a VCD, returning its session handle. */
  open(source: VcdSource, onProgress?: (percent: number) => void): Promise<Result<VcdSession>>;

  /** Every signal in the design, in declaration order. */
  hierarchy(sessionId: number): Promise<Result<readonly VcdSignal[]>>;

  /** Substring match over qualified paths. */
  search(sessionId: number, query: string, limit?: number): Promise<Result<readonly VcdSignal[]>>;

  /** Decimated changes for drawing: at most `pixelWidth` points per signal. */
  range(request: VcdRangeRequest): Promise<Result<VcdRangeResult>>;

  /** Exact, non-decimated changes — for protocol analysis and measurement. */
  trace(request: Omit<VcdRangeRequest, 'pixelWidth'>): Promise<Result<VcdRangeResult>>;

  /** Value of each signal in effect at `time`. */
  valuesAt(
    sessionId: number,
    signalIds: readonly number[],
    time: string,
  ): Promise<Result<Readonly<Record<string, string>>>>;

  /** Nearest matching transition from `time` in `direction`. */
  findTransition(request: VcdTransitionSearchRequest): Promise<Result<VcdTransitionSearchResult | null>>;

  /** Sample-by-sample comparison of two signals, possibly across sessions. */
  compare(request: VcdComparisonRequest): Promise<Result<VcdComparisonResult>>;

  close(sessionId: number): Promise<Result<void>>;
}

/** What to parse: a picked file, a fetched URL, or literal VCD text. */
export type VcdSource =
  | { readonly kind: 'file'; readonly file: File }
  | { readonly kind: 'url'; readonly url: string; readonly name: string }
  | { readonly kind: 'text'; readonly text: string; readonly name: string };

export const vcdSourceName = (source: VcdSource): string =>
  source.kind === 'file' ? source.file.name : source.name;
