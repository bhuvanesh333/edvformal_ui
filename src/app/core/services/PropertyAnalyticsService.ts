import { ProofStatus, isConclusive } from '../domain/enums';
import type { FormalProperty, PropertyFilter, PropertyGroup, PropertySummary } from '../domain/models';
import { propertyFullName } from '../domain/models';

/**
 * Pure read-model derivations over the property set.
 *
 * Lives in the domain so the same aggregation feeds the property table's
 * readout header, the status bar and the coverage dashboard without any of
 * them re-implementing the arithmetic.
 */
export class PropertyAnalyticsService {
  flatten(groups: readonly PropertyGroup[]): readonly FormalProperty[] {
    return groups.flatMap((group) => group.properties);
  }

  summarize(groups: readonly PropertyGroup[]): PropertySummary {
    const all = this.flatten(groups);
    const countOf = (status: ProofStatus) => all.filter((p) => p.status === status).length;

    return {
      total: all.length,
      proven: countOf(ProofStatus.Proven),
      falsified: countOf(ProofStatus.Falsified),
      bounded: countOf(ProofStatus.Bounded),
      undetermined: countOf(ProofStatus.Undetermined),
      running: countOf(ProofStatus.Running),
      errored: countOf(ProofStatus.Error),
      conclusive: all.filter((p) => isConclusive(p.status)).length,
    };
  }

  /** Properties still needing attention: bounded, undetermined or running. */
  countOpen(groups: readonly PropertyGroup[]): number {
    const summary = this.summarize(groups);
    return summary.bounded + summary.undetermined + summary.running;
  }

  applyFilter(groups: readonly PropertyGroup[], filter: PropertyFilter): readonly PropertyGroup[] {
    const query = filter.query.trim().toLowerCase();

    return groups
      .map((group) => ({
        ...group,
        properties: group.properties.filter((property) => {
          const statusMatches = filter.status === null || property.status === filter.status;
          const queryMatches =
            !query ||
            propertyFullName(property).toLowerCase().includes(query) ||
            property.module.toLowerCase().includes(query);
          return statusMatches && queryMatches;
        }),
      }))
      .filter((group) => group.properties.length > 0);
  }

  /** `conclusive/total` per instance, shown on the collapsible group rows. */
  groupProgress(group: PropertyGroup): { conclusive: number; total: number } {
    return {
      conclusive: group.properties.filter((p) => isConclusive(p.status)).length,
      total: group.properties.length,
    };
  }
}

export const propertyAnalytics = new PropertyAnalyticsService();
