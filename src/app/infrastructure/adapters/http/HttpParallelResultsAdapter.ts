import type { ParallelResultsPort } from '@core/ports';
import type {
  ParallelAssume,
  ParallelFcvMode,
  ParallelFcvRuleDetail,
  ParallelPropertyRawStatus,
  ParallelPropertyResult,
  ParallelResultsSummary,
} from '@core/domain/models';
import { mapResult, type Result } from '@core/result/Result';
import type { HttpClient } from './HttpClient';

/** Server payload uses snake_case; the domain model does not. */
interface ServerFcvRuleDetail {
  readonly src: string | null;
  readonly dest: string | null;
  readonly enable: string | null;
  readonly delay: string | null;
  readonly enable_delay: string | null;
  readonly enable_hold: string | null;
  readonly offset_delay: string | null;
  readonly actual_enable: string | null;
  readonly actual_delay: string | null;
  readonly actual_enable_delay: string | null;
  readonly actual_enable_hold: string | null;
  readonly actual_offset_delay: string | null;
}

interface ServerPropertyResult {
  readonly name: string;
  readonly kind: 'assert' | 'cover';
  readonly status: ParallelPropertyRawStatus;
  readonly depth: number;
  readonly depth_bounded: boolean;
  readonly elapsed: number;
  readonly detail: string;
  readonly line: number | null;
  readonly engine: string | null;
  readonly trace_vcd: string | null;
  readonly source_file: string | null;
  readonly definition: string | null;
  readonly fcv: ServerFcvRuleDetail | null;
  readonly max_depth: number | null;
}

interface ServerAssume {
  readonly name: string;
  readonly source_file: string;
  readonly line: number;
  readonly definition: string | null;
}

interface ServerPropertiesRead {
  readonly available: boolean;
  readonly running: boolean;
  readonly top_module: string | null;
  readonly solver: string | null;
  readonly total_elapsed_seconds: number | null;
  readonly results: readonly ServerPropertyResult[];
  readonly assumes: readonly ServerAssume[];
  readonly fcv_mode: ParallelFcvMode | null;
}

const toFcvDetail = (f: ServerFcvRuleDetail): ParallelFcvRuleDetail => ({
  ...(f.src === null ? {} : { src: f.src }),
  ...(f.dest === null ? {} : { dest: f.dest }),
  ...(f.enable === null ? {} : { enable: f.enable }),
  ...(f.delay === null ? {} : { delay: f.delay }),
  ...(f.enable_delay === null ? {} : { enableDelay: f.enable_delay }),
  ...(f.enable_hold === null ? {} : { enableHold: f.enable_hold }),
  ...(f.offset_delay === null ? {} : { offsetDelay: f.offset_delay }),
  ...(f.actual_enable === null ? {} : { actualEnable: f.actual_enable }),
  ...(f.actual_delay === null ? {} : { actualDelay: f.actual_delay }),
  ...(f.actual_enable_delay === null ? {} : { actualEnableDelay: f.actual_enable_delay }),
  ...(f.actual_enable_hold === null ? {} : { actualEnableHold: f.actual_enable_hold }),
  ...(f.actual_offset_delay === null ? {} : { actualOffsetDelay: f.actual_offset_delay }),
});

const toResult = (r: ServerPropertyResult): ParallelPropertyResult => ({
  name: r.name,
  kind: r.kind,
  status: r.status,
  depth: r.depth,
  depthBounded: r.depth_bounded,
  elapsedSeconds: r.elapsed,
  detail: r.detail,
  ...(r.line === null ? {} : { line: r.line }),
  ...(r.engine === null ? {} : { engine: r.engine }),
  ...(r.trace_vcd === null ? {} : { traceVcd: r.trace_vcd }),
  ...(r.source_file === null ? {} : { sourceFile: r.source_file }),
  ...(r.definition === null ? {} : { definition: r.definition }),
  ...(r.fcv === null ? {} : { fcv: toFcvDetail(r.fcv) }),
  ...(r.max_depth === null || r.max_depth === undefined ? {} : { maxDepth: r.max_depth }),
});

const toAssume = (a: ServerAssume): ParallelAssume => ({
  name: a.name,
  sourceFile: a.source_file,
  line: a.line,
  ...(a.definition === null ? {} : { definition: a.definition }),
});

/** REST implementation of `ParallelResultsPort` against edvformal_server. */
export class HttpParallelResultsAdapter implements ParallelResultsPort {
  constructor(private readonly http: HttpClient) {}

  async getResults(projectId: string): Promise<Result<ParallelResultsSummary>> {
    const response = await this.http.get<ServerPropertiesRead>(
      `/projects/${encodeURIComponent(projectId)}/properties`,
    );
    return mapResult(response, (body) => ({
      available: body.available,
      // `running` is a recent addition — an older server omits it entirely,
      // which reads the same as "not a live snapshot".
      running: body.running ?? false,
      ...(body.top_module === null ? {} : { topModule: body.top_module }),
      ...(body.solver === null ? {} : { solver: body.solver }),
      ...(body.total_elapsed_seconds === null ? {} : { totalElapsedSeconds: body.total_elapsed_seconds }),
      results: body.results.map(toResult),
      assumes: body.assumes.map(toAssume),
      ...(body.fcv_mode === null ? {} : { fcvMode: body.fcv_mode }),
    }));
  }
}
