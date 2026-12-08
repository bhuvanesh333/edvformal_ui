import type { ParallelResultsSummary } from '../domain/models';
import type { Result } from '../result/Result';

/** Port: a project's last `edv-parallel` run, read back from its own report. */
export interface ParallelResultsPort {
  getResults(projectId: string): Promise<Result<ParallelResultsSummary>>;
}
