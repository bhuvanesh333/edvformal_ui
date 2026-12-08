import { describe, expect, it } from 'vitest';
import type { SignalGroup } from '../../domain/models/waveform';
import {
  addSignalsToGroup,
  colorBySignalId,
  createGroup,
  deleteGroupSubtree,
  depthOf,
  dissolveGroup,
  groupById,
  groupPath,
  groupTree,
  moveGroupAmongSiblings,
  moveGroupToParent,
  moveSignalInGroup,
  removeSignalsFromGroup,
  renameGroup,
  replaceGroups,
  retainSignals,
  subtreeIds,
  subtreeSignalIds,
  suggestGroupName,
  toggleGroupExpanded,
  toggleGroupVisible,
} from './signalGroups';

const unwrap = (result: ReturnType<typeof createGroup>): readonly SignalGroup[] => {
  if (!result.ok) throw new Error(result.error);
  return result.groups;
};

/** clocks → (nested) resets ;  data */
const buildFixture = (): readonly SignalGroup[] => {
  let groups = unwrap(createGroup([], 'Clocks', [1, 2], null, 1));
  groups = unwrap(createGroup(groups, 'Resets', [3], 'group-1', 2));
  groups = unwrap(createGroup(groups, 'Data', [4, 5], null, 3));
  return groups;
};

describe('createGroup', () => {
  it('creates a top-level group with deduplicated signals', () => {
    const groups = unwrap(createGroup([], 'Clocks', [1, 1, 2], null, 1));

    expect(groups).toHaveLength(1);
    expect(groups[0].signalIds).toEqual([1, 2]);
    expect(groups[0].parentId).toBeNull();
    expect(groups[0].expanded).toBe(true);
    expect(groups[0].visible).toBe(true);
  });

  it('assigns colours round-robin', () => {
    let groups = unwrap(createGroup([], 'A', [], null, 1));
    groups = unwrap(createGroup(groups, 'B', [], null, 2));
    expect(groups[0].color).not.toBe(groups[1].color);
  });

  it('refuses a duplicate name under the same parent', () => {
    const groups = unwrap(createGroup([], 'Clocks', [], null, 1));
    const again = createGroup(groups, 'clocks', [], null, 2);

    expect(again.ok).toBe(false);
    if (!again.ok) expect(again.error).toContain('already exists');
  });

  it('allows the same name under different parents', () => {
    let groups = unwrap(createGroup([], 'CPU', [], null, 1));
    groups = unwrap(createGroup(groups, 'GPU', [], null, 2));
    groups = unwrap(createGroup(groups, 'Clocks', [], 'group-1', 3));

    const sibling = createGroup(groups, 'Clocks', [], 'group-2', 4);
    expect(sibling.ok).toBe(true);
  });

  it('refuses an empty name', () => {
    expect(createGroup([], '   ', [], null, 1).ok).toBe(false);
  });

  it('refuses a missing parent', () => {
    expect(createGroup([], 'X', [], 'nope', 1).ok).toBe(false);
  });

  it('inserts a subgroup inside its parent block, not at the end', () => {
    const groups = buildFixture();
    const next = unwrap(createGroup(groups, 'PLLs', [], 'group-1', 4));

    // Must land immediately after Resets, before the top-level Data group.
    expect(next.map((group) => group.name)).toEqual(['Clocks', 'Resets', 'PLLs', 'Data']);
  });
});

describe('groupTree', () => {
  it('nests subgroups under their parent with depths', () => {
    const tree = groupTree(buildFixture());

    expect(tree.map((node) => node.name)).toEqual(['Clocks', 'Data']);
    expect(tree[0].depth).toBe(0);
    expect(tree[0].children.map((child) => child.name)).toEqual(['Resets']);
    expect(tree[0].children[0].depth).toBe(1);
  });

  it('returns an empty tree for no groups', () => {
    expect(groupTree([])).toEqual([]);
  });
});

describe('subtree helpers', () => {
  const groups = buildFixture();

  it('lists a group and its descendants', () => {
    expect(subtreeIds(groups, 'group-1')).toEqual(['group-1', 'group-2']);
    expect(subtreeIds(groups, 'group-3')).toEqual(['group-3']);
  });

  it('returns nothing for an unknown id', () => {
    expect(subtreeIds(groups, 'nope')).toEqual([]);
  });

  it('collects every signal in a subtree, deduplicated', () => {
    expect(subtreeSignalIds(groups, 'group-1')).toEqual([1, 2, 3]);
  });

  it('reports depth by walking parents', () => {
    expect(depthOf(groups, 'group-1')).toBe(0);
    expect(depthOf(groups, 'group-2')).toBe(1);
  });

  it('builds a readable ancestry path', () => {
    expect(groupPath(groups, groupById(groups, 'group-2')!)).toBe('Clocks / Resets');
  });
});

describe('colorBySignalId', () => {
  it('tints a signal with its first containing group', () => {
    const groups = buildFixture();
    const colors = colorBySignalId(groups);

    expect(colors.get(1)).toBe(groups[0].color);
    expect(colors.get(3)).toBe(groups[1].color);
  });

  it('keeps the first group when a signal is in several', () => {
    let groups = unwrap(createGroup([], 'First', [7], null, 1));
    groups = unwrap(createGroup(groups, 'Second', [7], null, 2));

    expect(colorBySignalId(groups).get(7)).toBe(groups[0].color);
  });
});

describe('renameGroup', () => {
  it('renames and trims', () => {
    const result = renameGroup(buildFixture(), 'group-1', '  Timing  ');
    expect(result.ok && result.group.name).toBe('Timing');
  });

  it('refuses a name taken by a sibling', () => {
    expect(renameGroup(buildFixture(), 'group-3', 'Clocks').ok).toBe(false);
  });

  it('allows renaming to its own name', () => {
    expect(renameGroup(buildFixture(), 'group-1', 'Clocks').ok).toBe(true);
  });
});

describe('moveGroupToParent', () => {
  it('reparents a top-level group', () => {
    const result = moveGroupToParent(buildFixture(), 'group-3', 'group-1');
    expect(result.ok).toBe(true);
    if (result.ok) expect(groupById(result.groups, 'group-3')?.parentId).toBe('group-1');
  });

  it('promotes a subgroup to top level', () => {
    const result = moveGroupToParent(buildFixture(), 'group-2', null);
    expect(result.ok).toBe(true);
    if (result.ok) expect(groupById(result.groups, 'group-2')?.parentId).toBeNull();
  });

  it('refuses to move a group into itself', () => {
    expect(moveGroupToParent(buildFixture(), 'group-1', 'group-1').ok).toBe(false);
  });

  it('refuses to move a group inside its own subgroup', () => {
    // This would detach the subtree from the tree entirely.
    const result = moveGroupToParent(buildFixture(), 'group-1', 'group-2');
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error).toContain('own subgroups');
  });

  it('refuses a move that would collide with a sibling name', () => {
    let groups = buildFixture();
    groups = unwrap(createGroup(groups, 'Data', [], 'group-1', 4));
    // A second "Data" would now exist under group-1.
    expect(moveGroupToParent(groups, 'group-3', 'group-1').ok).toBe(false);
  });

  it('is a no-op when already under that parent', () => {
    const groups = buildFixture();
    const result = moveGroupToParent(groups, 'group-2', 'group-1');
    expect(result.ok && result.groups).toBe(groups);
  });

  it('carries descendants along with the moved group', () => {
    let groups = unwrap(createGroup(buildFixture(), 'Deep', [9], 'group-2', 4));
    const result = moveGroupToParent(groups, 'group-1', 'group-3');
    expect(result.ok).toBe(true);
    if (!result.ok) return;

    groups = result.groups;
    expect(groupById(groups, 'group-2')?.parentId).toBe('group-1');
    expect(groupById(groups, 'group-4')?.parentId).toBe('group-2');
    expect(depthOf(groups, 'group-4')).toBe(3);
  });
});

describe('deleteGroupSubtree / dissolveGroup', () => {
  it('deletes a group and everything under it', () => {
    const groups = deleteGroupSubtree(buildFixture(), 'group-1');
    expect(groups.map((group) => group.name)).toEqual(['Data']);
  });

  it('dissolving promotes subgroups to the parent', () => {
    const groups = dissolveGroup(buildFixture(), 'group-1');

    expect(groups.map((group) => group.name)).toEqual(['Resets', 'Data']);
    expect(groupById(groups, 'group-2')?.parentId).toBeNull();
  });

  it('dissolving never touches the underlying signals', () => {
    const groups = dissolveGroup(buildFixture(), 'group-1');
    expect(groupById(groups, 'group-2')?.signalIds).toEqual([3]);
  });
});

describe('signal membership', () => {
  it('adds signals, deduplicating', () => {
    const groups = addSignalsToGroup(buildFixture(), 'group-1', [2, 9]);
    expect(groupById(groups, 'group-1')?.signalIds).toEqual([1, 2, 9]);
  });

  it('removes signals', () => {
    const groups = removeSignalsFromGroup(buildFixture(), 'group-1', [1]);
    expect(groupById(groups, 'group-1')?.signalIds).toEqual([2]);
  });

  it('reorders a signal within its group', () => {
    const groups = moveSignalInGroup(buildFixture(), 'group-1', 1, 1);
    expect(groupById(groups, 'group-1')?.signalIds).toEqual([2, 1]);
  });

  it('ignores a reorder of a signal not in the group', () => {
    const groups = buildFixture();
    expect(moveSignalInGroup(groups, 'group-1', 99, 0)).toEqual(groups);
  });

  it('drops references to signals no longer in the design', () => {
    const groups = retainSignals(buildFixture(), new Set([1, 4]));
    expect(groupById(groups, 'group-1')?.signalIds).toEqual([1]);
    expect(groupById(groups, 'group-2')?.signalIds).toEqual([]);
    expect(groupById(groups, 'group-3')?.signalIds).toEqual([4]);
  });
});

describe('toggles', () => {
  it('flips visibility and expansion', () => {
    let groups = toggleGroupVisible(buildFixture(), 'group-1');
    expect(groupById(groups, 'group-1')?.visible).toBe(false);

    groups = toggleGroupExpanded(groups, 'group-1');
    expect(groupById(groups, 'group-1')?.expanded).toBe(false);
  });

  it('ignores an unknown id', () => {
    const groups = buildFixture();
    expect(toggleGroupVisible(groups, 'nope')).toBe(groups);
  });
});

describe('moveGroupAmongSiblings', () => {
  it('reorders top-level groups', () => {
    const groups = moveGroupAmongSiblings(buildFixture(), 'group-3', 0);
    expect(groups[0].name).toBe('Data');
  });

  it('keeps a moved group with its subtree', () => {
    const groups = moveGroupAmongSiblings(buildFixture(), 'group-1', 1);
    const names = groups.map((group) => group.name);
    expect(names.indexOf('Resets')).toBe(names.indexOf('Clocks') + 1);
  });
});

describe('suggestGroupName', () => {
  it('skips names already taken under that parent', () => {
    let groups = unwrap(createGroup([], 'Group 1', [], null, 1));
    groups = unwrap(createGroup(groups, 'Group 2', [], null, 2));

    expect(suggestGroupName(groups)).toBe('Group 3');
  });

  it('scopes suggestions to the parent', () => {
    const groups = unwrap(createGroup([], 'Group 1', [], null, 1));
    expect(suggestGroupName(groups, 'Group', 'group-1')).toBe('Group 1');
  });
});

describe('replaceGroups', () => {
  it('resets a parent reference that does not resolve', () => {
    const groups = replaceGroups([
      {
        id: 'a',
        name: 'A',
        color: '#fff',
        parentId: 'missing',
        signalIds: [1],
        expanded: true,
        visible: true,
      },
    ]);
    expect(groups[0].parentId).toBeNull();
  });

  it('breaks a cycle rather than dropping the groups', () => {
    const groups = replaceGroups([
      {
        id: 'a',
        name: 'A',
        color: '#fff',
        parentId: 'b',
        signalIds: [],
        expanded: true,
        visible: true,
      },
      {
        id: 'b',
        name: 'B',
        color: '#fff',
        parentId: 'a',
        signalIds: [],
        expanded: true,
        visible: true,
      },
    ]);

    expect(groups).toHaveLength(2);
    // A damaged layout still loads; at least one link is severed.
    expect(groups.filter((group) => group.parentId === null).length).toBeGreaterThan(0);
  });

  it('assigns ids to entries missing one, and dedupes signals', () => {
    const groups = replaceGroups([
      {
        id: '',
        name: 'A',
        color: '#fff',
        parentId: null,
        signalIds: [1, 1, 2],
        expanded: true,
        visible: true,
      },
    ]);

    expect(groups[0].id).toBe('group-1');
    expect(groups[0].signalIds).toEqual([1, 2]);
  });

  it('preserves a valid hierarchy unchanged', () => {
    const fixture = buildFixture();
    const restored = replaceGroups(fixture);

    expect(restored.map((group) => group.parentId)).toEqual(fixture.map((group) => group.parentId));
  });
});
