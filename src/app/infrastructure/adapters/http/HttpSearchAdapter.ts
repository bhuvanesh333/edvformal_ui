import { domainError, err, ok, type Result } from '@core/result/Result';
import type { SearchMatch, SearchOptions, SearchPort, SearchSummary } from '@core/ports';
import type { HttpClient } from './HttpClient';

/** The server's own event shapes, before they are mapped to the port's. */
interface WireMatch {
  readonly type: 'match';
  readonly path: string;
  readonly line: number;
  readonly column: number;
  readonly text: string;
  readonly match_start: number;
  readonly match_length: number;
}

interface WireSummary {
  readonly type: 'summary';
  readonly matched_files: number;
  readonly total_matches: number;
  readonly truncated: boolean;
  readonly elapsed_ms: number;
}

interface WireError {
  readonly type: 'error';
  readonly detail: string;
}

type WireEvent = WireMatch | WireSummary | WireError;

const isWireEvent = (value: unknown): value is WireEvent =>
  typeof value === 'object' && value !== null && 'type' in value;

/** REST implementation of `SearchPort` against edvformal_server. */
export class HttpSearchAdapter implements SearchPort {
  constructor(private readonly http: HttpClient) {}

  async search(
    projectId: string,
    query: string,
    onMatch: (match: SearchMatch) => void,
    options: SearchOptions = {},
  ): Promise<Result<SearchSummary>> {
    const params = new URLSearchParams({ query });
    if (options.caseSensitive) params.set('case_sensitive', 'true');
    if (options.isRegex) params.set('is_regex', 'true');
    if (options.include) params.set('include', options.include);
    if (options.includeGenerated) params.set('include_generated', 'true');
    if (options.maxResults) params.set('max_results', String(options.maxResults));

    let summary: SearchSummary | null = null;
    let failure: string | null = null;

    const streamed = await this.http.streamNdjson(
      `/projects/${encodeURIComponent(projectId)}/search?${params.toString()}`,
      (event) => {
        if (!isWireEvent(event)) return;
        if (event.type === 'match') {
          onMatch({
            path: event.path,
            line: event.line,
            column: event.column,
            text: event.text,
            matchStart: event.match_start,
            matchLength: event.match_length,
          });
        } else if (event.type === 'summary') {
          summary = {
            matchedFiles: event.matched_files,
            totalMatches: event.total_matches,
            truncated: event.truncated,
            elapsedMs: event.elapsed_ms,
          };
        } else if (event.type === 'error') {
          failure = event.detail;
        }
      },
      options.signal,
    );

    if (!streamed.ok) return streamed;
    // A search that failed partway through reports it in-band, because the
    // 200 status line was already sent before anything went wrong.
    if (failure) return err(domainError('TRANSPORT_FAILED', failure));
    if (!summary) {
      return err(domainError('TRANSPORT_FAILED', 'Search ended without a summary'));
    }
    return ok(summary);
  }
}
