import type { PropertyNetlist, YosysModule } from '@core/domain/models';
import type { NetlistRepository } from '@core/ports';
import { mapResult, type Result } from '@core/result/Result';
import type { HttpClient } from './HttpClient';

/** Wire shape of `NetlistRead` — snake_case, matching edvformal_server's JSON. */
interface NetlistWire {
  readonly modules: Record<string, YosysModule>;
  readonly seed_signals: readonly string[];
  readonly scoped: boolean;
  readonly definition?: string | null;
}

/** REST implementation of `NetlistRepository` against edvformal_server. */
export class HttpNetlistRepository implements NetlistRepository {
  constructor(private readonly http: HttpClient) {}

  async getPropertyNetlist(projectId: string, propertyName: string): Promise<Result<PropertyNetlist>> {
    const result = await this.http.get<NetlistWire>(
      `/projects/${projectId}/properties/${encodeURIComponent(propertyName)}/netlist`,
    );
    return mapResult(result, (wire) => ({
      modules: wire.modules,
      seedSignals: wire.seed_signals,
      scoped: wire.scoped,
      ...(wire.definition ? { definition: wire.definition } : {}),
    }));
  }
}
