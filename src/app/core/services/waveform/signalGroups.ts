import { SIGNAL_GROUP_COLORS, type SignalGroup, type SignalGroupNode } from '../../domain/models/waveform';

/**
 * Signal-group algebra.
 *
 * Ported from Edva_ui's `SignalGroupStore` as pure functions over an immutable
 * flat list. Keeping it framework-free means the uniqueness rule on names, the
 * cycle rule on reparenting, and the ordering/dedup bookkeeping are all
 * testable without a store, and the Redux slice that wraps this stays trivial.
 *
 * Groups nest to any depth. Storage is a flat array ordered by sibling
 * position, with `parentId` describing the shape.
 */

export type GroupResult =
  | {
      readonly ok: true;
      readonly groups: readonly SignalGroup[];
      readonly group: SignalGroup;
    }
  | { readonly ok: false; readonly error: string };

const dedupe = (ids: readonly number[]): number[] => [...new Set(ids)];

const clampIndex = (index: number, length: number): number => {
  if (!Number.isFinite(index) || index < 0) return 0;
  return Math.min(Math.trunc(index), length);
};

export const groupById = (groups: readonly SignalGroup[], id: string): SignalGroup | undefined =>
  groups.find((group) => group.id === id);

/** The nested view: top-level groups, each carrying its subgroups. */
export function groupTree(groups: readonly SignalGroup[]): readonly SignalGroupNode[] {
  const byParent = new Map<string | null, SignalGroup[]>();
  for (const group of groups) {
    const siblings = byParent.get(group.parentId) ?? [];
    siblings.push(group);
    byParent.set(group.parentId, siblings);
  }

  const build = (parentId: string | null, depth: number): SignalGroupNode[] =>
    (byParent.get(parentId) ?? []).map((group) => ({
      ...group,
      depth,
      children: build(group.id, depth + 1),
    }));

  return build(null, 0);
}

/** Group colour to tint a signal with — its first containing group. */
export function colorBySignalId(groups: readonly SignalGroup[]): ReadonlyMap<number, string> {
  const colors = new Map<number, string>();
  for (const group of groups) {
    for (const id of group.signalIds) {
      if (!colors.has(id)) colors.set(id, group.color);
    }
  }
  return colors;
}

/** The group's own id followed by every group nested beneath it. */
export function subtreeIds(groups: readonly SignalGroup[], id: string): string[] {
  const collected: string[] = [];
  const walk = (current: string) => {
    collected.push(current);
    for (const group of groups) {
      if (group.parentId === current) walk(group.id);
    }
  };
  if (groups.some((group) => group.id === id)) walk(id);
  return collected;
}

/** Every signal referenced anywhere in the subtree rooted at `id`. */
export function subtreeSignalIds(groups: readonly SignalGroup[], id: string): number[] {
  const ids = new Set(subtreeIds(groups, id));
  return dedupe(groups.filter((group) => ids.has(group.id)).flatMap((group) => group.signalIds));
}

export function depthOf(groups: readonly SignalGroup[], id: string): number {
  let depth = 0;
  let current = groupById(groups, id)?.parentId ?? null;

  // Bounded by the group count: these helpers never create a cycle.
  while (current && depth <= groups.length) {
    depth += 1;
    current = groupById(groups, current)?.parentId ?? null;
  }
  return depth;
}

/** Dot-joined ancestry, for a tooltip or a status line. */
export function groupPath(groups: readonly SignalGroup[], group: SignalGroup): string {
  const parts = [group.name];
  let current = group.parentId;
  let guard = 0;

  while (current && guard++ <= groups.length) {
    const parent = groupById(groups, current);
    if (!parent) break;
    parts.unshift(parent.name);
    current = parent.parentId;
  }
  return parts.join(' / ');
}

/**
 * Case-insensitive, and scoped to one parent: "Clocks" may exist under both
 * CPU and GPU, but not twice under the same group.
 */
function nameTaken(
  groups: readonly SignalGroup[],
  name: string,
  exceptId: string | null,
  parentId: string | null,
): boolean {
  const target = name.trim().toLocaleLowerCase();
  return groups.some(
    (group) =>
      group.id !== exceptId && group.parentId === parentId && group.name.toLocaleLowerCase() === target,
  );
}

function validateName(
  groups: readonly SignalGroup[],
  name: string,
  exceptId: string | null,
  parentId: string | null,
): { ok: true; name: string } | { ok: false; error: string } {
  const trimmed = name.trim();
  if (!trimmed) return { ok: false, error: 'Group name cannot be empty.' };

  if (nameTaken(groups, trimmed, exceptId, parentId)) {
    const where = parentId ? `inside ${groupById(groups, parentId)?.name ?? 'this group'}` : 'here';
    return {
      ok: false,
      error: `A group named "${trimmed}" already exists ${where}.`,
    };
  }
  return { ok: true, name: trimmed };
}

/** A name not yet taken among the target parent's children. */
export function suggestGroupName(
  groups: readonly SignalGroup[],
  base = 'Group',
  parentId: string | null = null,
): string {
  for (let index = 1; ; index += 1) {
    const candidate = `${base} ${index}`;
    if (!nameTaken(groups, candidate, null, parentId)) return candidate;
  }
}

export function createGroup(
  groups: readonly SignalGroup[],
  name: string,
  signalIds: readonly number[] = [],
  parentId: string | null = null,
  idSeed = groups.length + 1,
): GroupResult {
  if (parentId !== null && !groupById(groups, parentId)) {
    return { ok: false, error: 'The parent group no longer exists.' };
  }

  const validation = validateName(groups, name, null, parentId);
  if (!validation.ok) return validation;

  const group: SignalGroup = {
    id: `group-${idSeed}`,
    name: validation.name,
    color: SIGNAL_GROUP_COLORS[groups.length % SIGNAL_GROUP_COLORS.length],
    parentId,
    signalIds: dedupe(signalIds),
    expanded: true,
    visible: true,
  };

  if (parentId === null) return { ok: true, groups: [...groups, group], group };

  // Insert after the parent's existing descendants so a new subgroup lands
  // inside its parent's block rather than at the end of the whole list.
  const block = new Set(subtreeIds(groups, parentId));
  let insertAt = groups.length;
  for (let index = groups.length - 1; index >= 0; index -= 1) {
    if (block.has(groups[index].id)) {
      insertAt = index + 1;
      break;
    }
  }

  const next = [...groups];
  next.splice(insertAt, 0, group);
  return { ok: true, groups: next, group };
}

export function renameGroup(groups: readonly SignalGroup[], id: string, name: string): GroupResult {
  const parentId = groupById(groups, id)?.parentId ?? null;
  const validation = validateName(groups, name, id, parentId);
  if (!validation.ok) return validation;
  return patch(groups, id, (group) => ({ ...group, name: validation.name }));
}

/**
 * Reparents a group. Refused when the target sits inside the group being
 * moved, which would detach the subtree from the tree entirely.
 */
export function moveGroupToParent(
  groups: readonly SignalGroup[],
  id: string,
  parentId: string | null,
): GroupResult {
  const group = groupById(groups, id);
  if (!group) return { ok: false, error: 'Group no longer exists.' };
  if (parentId === id) return { ok: false, error: 'A group cannot contain itself.' };
  if (parentId !== null && !groupById(groups, parentId)) {
    return { ok: false, error: 'The target group no longer exists.' };
  }
  if (parentId !== null && subtreeIds(groups, id).includes(parentId)) {
    return {
      ok: false,
      error: 'A group cannot be moved inside one of its own subgroups.',
    };
  }
  if (group.parentId === parentId) return { ok: true, groups, group };

  const conflict = validateName(groups, group.name, id, parentId);
  if (!conflict.ok) return conflict;

  const moving = new Set(subtreeIds(groups, id));
  const subtree = groups
    .filter((entry) => moving.has(entry.id))
    .map((entry) => (entry.id === id ? { ...entry, parentId } : entry));
  const rest = groups.filter((entry) => !moving.has(entry.id));

  if (parentId === null) {
    const next = [...rest, ...subtree];
    return { ok: true, groups: next, group: groupById(next, id)! };
  }

  let insertAt = rest.length;
  for (let index = rest.length - 1; index >= 0; index -= 1) {
    if (rest[index].id === parentId || isDescendantOf(rest, rest[index].id, parentId)) {
      insertAt = index + 1;
      break;
    }
  }

  const next = [...rest];
  next.splice(insertAt, 0, ...subtree);
  return { ok: true, groups: next, group: groupById(next, id)! };
}

/** Removes the group and everything nested inside it. */
export function deleteGroupSubtree(groups: readonly SignalGroup[], id: string): readonly SignalGroup[] {
  const removing = new Set(subtreeIds(groups, id));
  return groups.filter((group) => !removing.has(group.id));
}

/**
 * Removes one group, promoting its subgroups to its own parent. The signals it
 * referenced are untouched — they simply stop being grouped by it.
 */
export function dissolveGroup(groups: readonly SignalGroup[], id: string): readonly SignalGroup[] {
  const group = groupById(groups, id);
  if (!group) return groups;

  return groups
    .filter((entry) => entry.id !== id)
    .map((entry) => (entry.parentId === id ? { ...entry, parentId: group.parentId } : entry));
}

export const setGroupColor = (groups: readonly SignalGroup[], id: string, color: string) =>
  patchOrSame(groups, id, (group) => ({ ...group, color }));

export const toggleGroupVisible = (groups: readonly SignalGroup[], id: string) =>
  patchOrSame(groups, id, (group) => ({ ...group, visible: !group.visible }));

export const toggleGroupExpanded = (groups: readonly SignalGroup[], id: string) =>
  patchOrSame(groups, id, (group) => ({ ...group, expanded: !group.expanded }));

export const addSignalsToGroup = (groups: readonly SignalGroup[], id: string, signalIds: readonly number[]) =>
  patchOrSame(groups, id, (group) => ({
    ...group,
    signalIds: dedupe([...group.signalIds, ...signalIds]),
  }));

export function removeSignalsFromGroup(
  groups: readonly SignalGroup[],
  id: string,
  signalIds: readonly number[],
): readonly SignalGroup[] {
  const removing = new Set(signalIds);
  return patchOrSame(groups, id, (group) => ({
    ...group,
    signalIds: group.signalIds.filter((signalId) => !removing.has(signalId)),
  }));
}

/** Drops a signal reference at `targetIndex` within its group. */
export function moveSignalInGroup(
  groups: readonly SignalGroup[],
  id: string,
  signalId: number,
  targetIndex: number,
): readonly SignalGroup[] {
  return patchOrSame(groups, id, (group) => {
    const from = group.signalIds.indexOf(signalId);
    if (from === -1) return group;

    const signalIds = [...group.signalIds];
    signalIds.splice(from, 1);
    signalIds.splice(clampIndex(targetIndex, signalIds.length), 0, signalId);
    return { ...group, signalIds };
  });
}

/** Reorders a group among its own siblings; `targetIndex` is sibling-relative. */
export function moveGroupAmongSiblings(
  groups: readonly SignalGroup[],
  id: string,
  targetIndex: number,
): readonly SignalGroup[] {
  const group = groupById(groups, id);
  if (!group) return groups;

  const moving = new Set(subtreeIds(groups, id));
  const siblings = groups.filter((entry) => entry.parentId === group.parentId && entry.id !== id);
  const anchor = siblings[clampIndex(targetIndex, siblings.length)];
  const subtree = groups.filter((entry) => moving.has(entry.id));
  const rest = groups.filter((entry) => !moving.has(entry.id));
  const insertAt = anchor ? rest.findIndex((entry) => entry.id === anchor.id) : rest.length;

  const next = [...rest];
  next.splice(insertAt < 0 ? rest.length : insertAt, 0, ...subtree);
  return next;
}

/** Drops references to signals that are no longer in the loaded design. */
export function retainSignals(
  groups: readonly SignalGroup[],
  existingIds: ReadonlySet<number>,
): readonly SignalGroup[] {
  return groups.map((group) => ({
    ...group,
    signalIds: group.signalIds.filter((id) => existingIds.has(id)),
  }));
}

/**
 * Replaces every group, as when loading a saved layout.
 *
 * Parent references that do not resolve — or that would form a cycle — are
 * reset to top level rather than dropping the group, so a damaged layout still
 * loads with its signals intact.
 */
export function replaceGroups(groups: readonly SignalGroup[]): readonly SignalGroup[] {
  const normalized = groups.map((group, index) => ({
    ...group,
    id: group.id || `group-${index + 1}`,
    parentId: group.parentId ?? null,
    signalIds: dedupe(group.signalIds),
  }));

  const known = new Set(normalized.map((group) => group.id));
  const byId = new Map(normalized.map((group) => [group.id, group] as const));

  return normalized.map((group) => {
    if (group.parentId === null) return group;
    if (!known.has(group.parentId)) return { ...group, parentId: null };

    // Walk up; a cycle or an over-deep chain reverts this group to top level.
    const seen = new Set<string>([group.id]);
    let current: string | null = group.parentId;
    while (current) {
      if (seen.has(current)) return { ...group, parentId: null };
      seen.add(current);
      current = byId.get(current)?.parentId ?? null;
    }
    return group;
  });
}

function patch(
  groups: readonly SignalGroup[],
  id: string,
  update: (group: SignalGroup) => SignalGroup,
): GroupResult {
  let patched: SignalGroup | undefined;
  const next = groups.map((group) => {
    if (group.id !== id) return group;
    patched = update(group);
    return patched;
  });

  return patched
    ? { ok: true, groups: next, group: patched }
    : { ok: false, error: 'Group no longer exists.' };
}

function patchOrSame(
  groups: readonly SignalGroup[],
  id: string,
  update: (group: SignalGroup) => SignalGroup,
): readonly SignalGroup[] {
  const result = patch(groups, id, update);
  return result.ok ? result.groups : groups;
}

function isDescendantOf(groups: readonly SignalGroup[], id: string, ancestorId: string): boolean {
  let current = groupById(groups, id)?.parentId ?? null;
  let guard = 0;

  while (current && guard++ <= groups.length) {
    if (current === ancestorId) return true;
    current = groupById(groups, current)?.parentId ?? null;
  }
  return false;
}
