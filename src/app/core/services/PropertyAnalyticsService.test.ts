import { describe, expect, it } from 'vitest';
import { ProofStatus, PropertyKind } from '../domain/enums';
import type { FormalProperty, PropertyGroup } from '../domain/models';
import { PropertyAnalyticsService } from './PropertyAnalyticsService';

const analytics = new PropertyAnalyticsService();

const property = (
  name: string,
  status: ProofStatus,
  instance = 'u_fifo',
  module = 'fifo_ctrl',
): FormalProperty => ({
  id: `${instance}.${name}`,
  name,
  instance,
  module,
  kind: PropertyKind.Assert,
  status,
  bound: null,
  engine: 'Hp (1)',
  elapsedSeconds: 1,
  isRunning: status === ProofStatus.Running,
  traceCount: 0,
  tags: [],
  isDisabled: false,
});

const GROUPS: readonly PropertyGroup[] = [
  {
    instance: 'u_fifo',
    module: 'fifo_ctrl',
    properties: [
      property('no_overflow', ProofStatus.Proven),
      property('wptr_stable', ProofStatus.Falsified),
      property('rptr_gray', ProofStatus.Bounded),
    ],
  },
  {
    instance: 'u_arb',
    module: 'rr_arbiter',
    properties: [
      property('grant_onehot', ProofStatus.Running, 'u_arb', 'rr_arbiter'),
      property('no_starvation', ProofStatus.Undetermined, 'u_arb', 'rr_arbiter'),
      property('legacy', ProofStatus.Error, 'u_arb', 'rr_arbiter'),
    ],
  },
];

describe('PropertyAnalyticsService', () => {
  it('flattens groups into a single property list', () => {
    expect(analytics.flatten(GROUPS)).toHaveLength(6);
  });

  it('counts each status exactly once', () => {
    const summary = analytics.summarize(GROUPS);

    expect(summary).toEqual({
      total: 6,
      proven: 1,
      falsified: 1,
      bounded: 1,
      undetermined: 1,
      running: 1,
      errored: 1,
      conclusive: 2,
    });
  });

  it('treats proven and bounded as conclusive', () => {
    expect(analytics.summarize(GROUPS).conclusive).toBe(2);
  });

  it('counts bounded, undetermined and running as open', () => {
    expect(analytics.countOpen(GROUPS)).toBe(3);
  });

  it('returns zeroes for an empty set', () => {
    const summary = analytics.summarize([]);

    expect(summary.total).toBe(0);
    expect(summary.conclusive).toBe(0);
    expect(analytics.countOpen([])).toBe(0);
  });

  it('filters by status and drops emptied groups', () => {
    const filtered = analytics.applyFilter(GROUPS, {
      query: '',
      status: ProofStatus.Proven,
    });

    expect(filtered).toHaveLength(1);
    expect(filtered[0].instance).toBe('u_fifo');
    expect(filtered[0].properties).toHaveLength(1);
  });

  it('filters by free-text query against the full name', () => {
    const filtered = analytics.applyFilter(GROUPS, {
      query: 'starv',
      status: null,
    });

    expect(filtered).toHaveLength(1);
    expect(filtered[0].properties[0].name).toBe('no_starvation');
  });

  it('matches the query against the module name too', () => {
    const filtered = analytics.applyFilter(GROUPS, {
      query: 'rr_arbiter',
      status: null,
    });

    expect(filtered).toHaveLength(1);
    expect(filtered[0].properties).toHaveLength(3);
  });

  it('is case-insensitive', () => {
    expect(analytics.applyFilter(GROUPS, { query: 'GRANT_ONEHOT', status: null })).toHaveLength(1);
  });

  it('combines status and query filters', () => {
    const filtered = analytics.applyFilter(GROUPS, {
      query: 'u_fifo',
      status: ProofStatus.Bounded,
    });

    expect(filtered).toHaveLength(1);
    expect(filtered[0].properties[0].name).toBe('rptr_gray');
  });

  it('returns every group for an empty filter', () => {
    expect(analytics.applyFilter(GROUPS, { query: '', status: null })).toHaveLength(2);
  });

  it('reports per-group conclusive progress', () => {
    expect(analytics.groupProgress(GROUPS[0])).toEqual({
      conclusive: 2,
      total: 3,
    });
    expect(analytics.groupProgress(GROUPS[1])).toEqual({
      conclusive: 0,
      total: 3,
    });
  });
});
