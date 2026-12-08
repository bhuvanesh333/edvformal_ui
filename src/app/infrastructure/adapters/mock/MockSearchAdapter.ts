import type { SearchMatch, SearchOptions, SearchPort, SearchSummary } from '@core/ports';
import { ok, type Result } from '@core/result/Result';
import { simulate } from './latency';

/** A handful of plausible hits, streamed the way the real adapter streams
 * them (one at a time, with a pause between) so the results list exercises
 * its incremental-arrival path in mock mode too. */
const SEEDED: readonly Omit<SearchMatch, 'matchStart' | 'matchLength'>[] = [
  {
    path: 'design/alu.sv',
    line: 42,
    column: 3,
    text: '  always_ff @(posedge clk) begin',
  },
  {
    path: 'design/alu.sv',
    line: 88,
    column: 7,
    text: '      result_q <= result_d;',
  },
  {
    path: 'props/alu_props.sv',
    line: 17,
    column: 3,
    text: '  assert property (@(posedge clk) valid |-> ready);',
  },
];

export class MockSearchAdapter implements SearchPort {
  async search(
    _projectId: string,
    query: string,
    onMatch: (match: SearchMatch) => void,
    _options: SearchOptions = {},
  ): Promise<Result<SearchSummary>> {
    const needle = query.toLowerCase();
    const hits = SEEDED.filter((hit) => hit.text.toLowerCase().includes(needle));

    for (const hit of hits) {
      const matchStart = hit.text.toLowerCase().indexOf(needle);
      onMatch({ ...hit, matchStart, matchLength: query.length });
      await new Promise((resolve) => setTimeout(resolve, 60));
    }

    return simulate(
      ok({
        matchedFiles: new Set(hits.map((hit) => hit.path)).size,
        totalMatches: hits.length,
        truncated: false,
        elapsedMs: hits.length * 60,
      }),
    );
  }
}
