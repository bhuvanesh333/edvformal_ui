import { describe, expect, it } from 'vitest';
import type { ParallelPropertyResult } from '@core/domain/models';
import { groupPropertyRows, groupRowKeys, isGroupRow } from './groupPropertyRows';

const result = (name: string): ParallelPropertyResult => ({
  name,
  kind: 'cover',
  status: 'PASS',
  depth: 1,
  depthBounded: false,
  elapsedSeconds: 0.3,
  detail: '',
});

const SVA = 'u_controller.controller_fsm_i.i_cv32e40x_controller_fsm_sva';

describe('groupPropertyRows', () => {
  it('collapses a shared instance prefix into one parent row', () => {
    const rows = groupPropertyRows([
      result(`${SVA}.c_reach_sleep`),
      result(`${SVA}.c_woke_to_debug_reached`),
      result(`${SVA}.c_wfi_or_wfe_reached`),
    ]);

    expect(rows).toHaveLength(1);
    expect(rows[0].name).toBe(SVA);
    expect(rows[0].groupCount).toBe(3);
    expect(rows[0].children?.map((c) => c.displayName)).toEqual([
      'c_reach_sleep',
      'c_woke_to_debug_reached',
      'c_wfi_or_wfe_reached',
    ]);
  });

  it('keeps the full name available on children for selection and lookup', () => {
    const rows = groupPropertyRows([result(`${SVA}.a`), result(`${SVA}.b`)]);
    expect(rows[0].children?.map((c) => c.name)).toEqual([`${SVA}.a`, `${SVA}.b`]);
  });

  it('leaves a lone property flat rather than wrapping it in a group of one', () => {
    // A parent with a single child adds nesting without removing repetition.
    const rows = groupPropertyRows([result('u_top.u_only.c_single')]);
    expect(rows).toHaveLength(1);
    expect(isGroupRow(rows[0])).toBe(false);
    expect(rows[0].displayName).toBe('u_top.u_only.c_single');
  });

  it('leaves a property with no prefix flat', () => {
    const rows = groupPropertyRows([result('c_bare'), result('c_other')]);
    expect(rows.every((r) => !isGroupRow(r))).toBe(true);
    expect(rows.map((r) => r.displayName)).toEqual(['c_bare', 'c_other']);
  });

  it('separates different instances into their own groups', () => {
    const rows = groupPropertyRows([
      result('u_a.sva.p1'),
      result('u_b.sva.p1'),
      result('u_a.sva.p2'),
      result('u_b.sva.p2'),
    ]);
    expect(rows.map((r) => r.name)).toEqual(['u_a.sva', 'u_b.sva']);
    expect(rows.map((r) => r.groupCount)).toEqual([2, 2]);
  });

  it('preserves first-appearance order rather than re-sorting', () => {
    // The caller may have already sorted or filtered; grouping must not
    // silently reorder the table underneath them.
    const rows = groupPropertyRows([
      result('u_z.sva.p1'),
      result('u_a.sva.p1'),
      result('u_z.sva.p2'),
      result('u_a.sva.p2'),
    ]);
    expect(rows.map((r) => r.name)).toEqual(['u_z.sva', 'u_a.sva']);
  });

  it('mixes grouped and flat rows in one list', () => {
    const rows = groupPropertyRows([result(`${SVA}.a`), result('standalone'), result(`${SVA}.b`)]);
    expect(rows.map((r) => r.name)).toEqual([SVA, 'standalone']);
    expect(rows[0].groupCount).toBe(2);
    expect(isGroupRow(rows[1])).toBe(false);
  });

  it('reports every group key so they can all start expanded', () => {
    const rows = groupPropertyRows([result('u_a.sva.p1'), result('u_a.sva.p2'), result('lonely')]);
    expect(groupRowKeys(rows)).toEqual(['u_a.sva']);
  });

  it('returns nothing for no input', () => {
    expect(groupPropertyRows([])).toEqual([]);
  });
});
