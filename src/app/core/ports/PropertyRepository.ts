import type { FormalProperty, PropertyGroup } from '../domain/models';
import type { Result } from '../result/Result';

/** Port: formal properties and their proof state. */
export interface PropertyRepository {
  listGroups(): Promise<Result<readonly PropertyGroup[]>>;
  getById(propertyId: string): Promise<Result<FormalProperty>>;
  /** Re-run a single property; resolves once the request is accepted. */
  rerun(propertyId: string): Promise<Result<void>>;
}
