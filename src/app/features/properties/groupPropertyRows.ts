import type { ParallelPropertyResult } from '@core/domain/models';

/**
 * Groups property rows under the instance path they belong to.
 *
 * `edv-parallel` names every property by its full hierarchical path, so a
 * design that binds one SVA module into one instance produces a table where
 * the same long prefix is repeated on every row —
 * `u_controller.controller_fsm_i.i_cv32e40x_controller_fsm_sva.c_reach_sleep`,
 * a hundred times over, with only the last segment ever differing. The
 * prefix is the part an operator already knows; the leaf is the part they
 * are reading.
 *
 * Collapsing the shared prefix into a parent row leaves the leaf names
 * aligned and scannable, and gives somewhere to hang a per-instance count.
 */

/** A table row: either a real property, or a parent standing for an instance. */
export type PropertyRow = ParallelPropertyResult & {
  /** Present only on a group row — real results never carry it. */
  readonly groupCount?: number;
  readonly children?: PropertyRow[];
  /** What the Name column should print: the leaf under a group, the shared
   * prefix on a group row, and the untouched full name for an ungrouped row. */
  readonly displayName: string;
};

export function isGroupRow(row: PropertyRow): boolean {
  return row.groupCount !== undefined;
}

/** Splits `a.b.c` into `["a.b", "c"]`; `["", "c"]` when there is no prefix. */
function splitPath(name: string): readonly [string, string] {
  const cut = name.lastIndexOf('.');
  return cut === -1 ? ['', name] : [name.slice(0, cut), name.slice(cut + 1)];
}

/**
 * Builds the grouped row list, preserving the order rows arrived in.
 *
 * A prefix shared by only one property is deliberately left flat: a parent
 * row wrapping a single child adds a level of nesting and an extra click
 * without removing any repetition, which is the only thing grouping is here
 * to do. Properties with no prefix at all stay flat for the same reason.
 *
 * Order follows first appearance rather than being re-sorted, so a table the
 * caller has already filtered or sorted is not silently reordered underneath
 * them.
 */
export function groupPropertyRows(results: readonly ParallelPropertyResult[]): PropertyRow[] {
  const byPrefix = new Map<string, ParallelPropertyResult[]>();
  for (const result of results) {
    const [prefix] = splitPath(result.name);
    if (!prefix) continue;
    const bucket = byPrefix.get(prefix);
    if (bucket) bucket.push(result);
    else byPrefix.set(prefix, [result]);
  }

  const rows: PropertyRow[] = [];
  const emitted = new Set<string>();

  for (const result of results) {
    const [prefix, leaf] = splitPath(result.name);
    const siblings = prefix ? byPrefix.get(prefix) : undefined;

    if (!siblings || siblings.length < 2) {
      rows.push({ ...result, displayName: result.name });
      continue;
    }
    if (emitted.has(prefix)) continue;
    emitted.add(prefix);

    rows.push({
      // Spread the first child so the row still satisfies the result shape
      // the table is typed against; every column renderer branches on
      // `isGroupRow` before reading any of it, so none of these values are
      // ever displayed. `name` stays unique (the prefix) for `rowKey`, and
      // cannot collide with a real property: a property whose full name
      // equalled the prefix would have to have no leaf segment.
      ...siblings[0],
      name: prefix,
      displayName: prefix,
      groupCount: siblings.length,
      children: siblings.map((child) => ({
        ...child,
        displayName: splitPath(child.name)[1],
      })),
    });
    void leaf;
  }

  return rows;
}

/** Every group row's key, for expanding them all by default. */
export function groupRowKeys(rows: readonly PropertyRow[]): string[] {
  return rows.filter(isGroupRow).map((row) => row.name);
}
