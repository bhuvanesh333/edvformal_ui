import type { PropertyNetlist } from '../domain/models/netlist';
import type { Result } from '../result/Result';

/** Port: a property's cone-of-influence netlist, from a real backend `yosys`
 * elaboration — see `edvformal_server`'s `/properties/{name}/netlist`. */
export interface NetlistRepository {
  getPropertyNetlist(projectId: string, propertyName: string): Promise<Result<PropertyNetlist>>;
}
