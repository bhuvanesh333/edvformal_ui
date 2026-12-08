import type { FormalProperty, PropertyGroup } from '@core/domain/models';
import type { PropertyRepository } from '@core/ports';
import { err, notFound, ok, type Result } from '@core/result/Result';
import { propertyAnalytics } from '@core/services/PropertyAnalyticsService';
import { simulate } from './latency';
import { SEED_PROPERTY_GROUPS } from './seed';

export class MockPropertyRepository implements PropertyRepository {
  private groups: readonly PropertyGroup[] = SEED_PROPERTY_GROUPS;

  async listGroups(): Promise<Result<readonly PropertyGroup[]>> {
    return simulate(ok(this.groups));
  }

  async getById(propertyId: string): Promise<Result<FormalProperty>> {
    const found = propertyAnalytics.flatten(this.groups).find((p) => p.id === propertyId);
    if (!found) return simulate(err(notFound(`Property "${propertyId}"`)));
    return simulate(ok(found));
  }

  async rerun(propertyId: string): Promise<Result<void>> {
    const exists = propertyAnalytics.flatten(this.groups).some((p) => p.id === propertyId);
    if (!exists) return simulate(err(notFound(`Property "${propertyId}"`)));
    return simulate(ok(undefined), 240);
  }
}
