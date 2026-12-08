import type { RtlDesign, RtlLogic } from '@core/domain/models/schematic';
import type {
  RtlEngineStatus,
  RtlLogicRequest,
  RtlSchematicPort,
  RtlSchematicRequest,
} from '@core/ports/RtlSchematicPort';
import type { Result } from '@core/result/Result';
import type { HttpClient } from '../http/HttpClient';

/**
 * `RtlSchematicPort` over edvformal_server, which runs Slang and Yosys.
 *
 * Elaboration is a process launch that can take tens of seconds on a large
 * design, so these are POSTs carrying the full request rather than cacheable
 * GETs — and the caller drives them through an explicit action, not a query
 * that might refetch on focus.
 */
export class HttpRtlSchematicAdapter implements RtlSchematicPort {
  constructor(private readonly http: HttpClient) {}

  // `status`/`generate` (the Slang connectivity view) have no server-side
  // implementation yet — these two endpoints don't exist on edvformal_server.
  status(request: RtlSchematicRequest): Promise<Result<RtlEngineStatus>> {
    return this.http.get<RtlEngineStatus>(`/projects/${request.projectId}/schematic/status`);
  }

  generate(request: RtlSchematicRequest): Promise<Result<RtlDesign>> {
    const { projectId, ...body } = request;
    return this.http.post<RtlDesign>(`/projects/${projectId}/schematic/connectivity`, body);
  }

  logicStatus(request: RtlSchematicRequest): Promise<Result<RtlEngineStatus>> {
    return this.http.get<RtlEngineStatus>(`/projects/${request.projectId}/schematic/logic/status`);
  }

  logic(request: RtlLogicRequest): Promise<Result<RtlLogic>> {
    const { projectId, ...body } = request;
    return this.http.post<RtlLogic>(`/projects/${projectId}/schematic/logic`, body);
  }
}
