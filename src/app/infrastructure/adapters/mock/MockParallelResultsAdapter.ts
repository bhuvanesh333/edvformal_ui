import type { ParallelResultsPort } from '@core/ports';
import type { ParallelResultsSummary } from '@core/domain/models';
import { ok, type Result } from '@core/result/Result';
import { simulate } from './latency';

/** No real project in mock mode has ever run `edv-parallel` — nothing to report. */
const EMPTY: ParallelResultsSummary = {
  available: false,
  running: false,
  results: [],
  assumes: [],
};

export class MockParallelResultsAdapter implements ParallelResultsPort {
  async getResults(_projectId: string): Promise<Result<ParallelResultsSummary>> {
    return simulate(ok(EMPTY));
  }
}
