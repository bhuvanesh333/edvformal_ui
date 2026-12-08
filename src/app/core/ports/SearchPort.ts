import type { Result } from '../result/Result';

/** One occurrence of the query on one line of one file. */
export interface SearchMatch {
  readonly path: string;
  /** 1-based, matching what `CodeEditor`'s `revealLine` expects. */
  readonly line: number;
  /** 1-based column of the match within the line. */
  readonly column: number;
  /** The whole matching line, for context around the hit. */
  readonly text: string;
  /** 0-based index of the match within `text`, for highlighting. */
  readonly matchStart: number;
  /** Length of the match in characters; `0` when the server could not
   * determine a range (an uncompilable regex), meaning "no highlight". */
  readonly matchLength: number;
}

/** How a finished search turned out. */
export interface SearchSummary {
  readonly matchedFiles: number;
  readonly totalMatches: number;
  /** True when the result cap stopped the search before it finished — the
   * operator is seeing a prefix of the real answer, not all of it. */
  readonly truncated: boolean;
  readonly elapsedMs: number;
}

export interface SearchOptions {
  readonly caseSensitive?: boolean;
  /** Treat the query as a regular expression rather than literal text. */
  readonly isRegex?: boolean;
  /** Restrict to paths matching this glob, e.g. `*.sv`. */
  readonly include?: string;
  /** Also search generated content under `run/` — solver scratch and copied
   * sources, which hold duplicates of every design file. Off by default. */
  readonly includeGenerated?: boolean;
  readonly maxResults?: number;
  /** Aborts the search — both the request and the process behind it. */
  readonly signal?: AbortSignal;
}

/**
 * Port: project-wide text search.
 *
 * Results arrive through `onMatch` as they are found rather than in the
 * resolved value, because a search over a large design can run for seconds
 * and match thousands of lines. Streaming lets the results list fill while
 * the search is still running; the promise resolves with the summary once it
 * finishes.
 */
export interface SearchPort {
  search(
    projectId: string,
    query: string,
    onMatch: (match: SearchMatch) => void,
    options?: SearchOptions,
  ): Promise<Result<SearchSummary>>;
}
