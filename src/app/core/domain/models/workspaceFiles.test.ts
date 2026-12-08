import { describe, expect, it } from 'vitest';
import {
  applyChange,
  applyChangeToTree,
  attachChildren,
  isUnder,
  loadedDirectories,
  parentPath,
  sortEntries,
  type WorkspaceFileChange,
  type WorkspaceFileNode,
} from './workspaceFiles';

const file = (path: string): WorkspaceFileNode => ({
  name: path.slice(path.lastIndexOf('/') + 1),
  path,
  isDirectory: false,
});

const dir = (path: string, children?: WorkspaceFileNode[]): WorkspaceFileNode => ({
  name: path.slice(path.lastIndexOf('/') + 1),
  path,
  isDirectory: true,
  hasChildren: (children?.length ?? 0) > 0,
  ...(children ? { children } : {}),
});

const change = (
  kind: WorkspaceFileChange['kind'],
  path: string,
  isDirectory = false,
): WorkspaceFileChange => ({ kind, path, isDirectory });

describe('path helpers', () => {
  it('resolves the parent directory', () => {
    expect(parentPath('run/fifo.sby')).toBe('run');
    expect(parentPath('a/b/c.sv')).toBe('a/b');
    expect(parentPath('README.md')).toBe('');
  });

  it('tests containment, treating the root as containing everything', () => {
    expect(isUnder('run/fifo.sby', 'run')).toBe(true);
    expect(isUnder('run', 'run')).toBe(true);
    expect(isUnder('runner/x', 'run')).toBe(false);
    expect(isUnder('anything', '')).toBe(true);
  });
});

describe('applyChange', () => {
  const entries = [dir('design'), file('README.md')];

  it('inserts a created child in sorted position', () => {
    const next = applyChange('', entries, change('created', 'props', true));
    expect(next.map((e) => e.name)).toEqual(['design', 'props', 'README.md']);
  });

  it('removes a deleted child', () => {
    const next = applyChange('', entries, change('deleted', 'README.md'));
    expect(next.map((e) => e.name)).toEqual(['design']);
  });

  it('ignores changes that belong to another directory', () => {
    const next = applyChange('', entries, change('created', 'design/fifo.sv'));
    expect(next).toBe(entries);
  });

  it('ignores a modification to an entry it already lists', () => {
    const next = applyChange('', entries, change('modified', 'README.md'));
    expect(next).toBe(entries);
  });

  it('does not duplicate an entry that is already present', () => {
    const next = applyChange('', entries, change('created', 'README.md'));
    expect(next).toBe(entries);
  });
});

describe('applyChangeToTree', () => {
  const tree = [dir('run', [file('run/fifo_proof.sby')]), dir('design', [file('design/fifo.sv')])];

  it('applies a change to a nested directory', () => {
    const next = applyChangeToTree(tree, change('created', 'run/engine_0'), '');
    const run = next.find((e) => e.path === 'run');

    expect(run?.children?.map((c) => c.name)).toEqual(['engine_0', 'fifo_proof.sby']);
    // Untouched branches keep their identity, so React skips re-rendering them.
    expect(next.find((e) => e.path === 'design')).toBe(tree[1]);
  });

  it('removes a nested entry', () => {
    const next = applyChangeToTree(tree, change('deleted', 'design/fifo.sv'), '');
    const design = next.find((e) => e.path === 'design');

    expect(design?.children).toEqual([]);
    expect(design?.hasChildren).toBe(false);
  });

  it('ignores a change under a directory whose children were never fetched', () => {
    const unfetched = [dir('run')];
    const next = applyChangeToTree(unfetched, change('created', 'run/deep/file.txt'), '');
    expect(next).toBe(unfetched);
  });
});

describe('sortEntries', () => {
  it('puts directories first, then files, case-insensitively', () => {
    const sorted = sortEntries([file('b.sv'), dir('Zed'), file('A.sv'), dir('alpha')]);
    expect(sorted.map((e) => e.name)).toEqual(['alpha', 'Zed', 'A.sv', 'b.sv']);
  });
});

describe('attachChildren', () => {
  it('replaces the root listing', () => {
    const next = attachChildren([], '', [file('b.sv'), dir('rtl')]);
    expect(next.map((e) => e.path)).toEqual(['rtl', 'b.sv']);
  });

  it('grafts children onto a nested directory and sorts them', () => {
    const tree = [dir('rtl', [dir('rtl/fifo')])];
    const next = attachChildren(tree, 'rtl/fifo', [file('rtl/fifo/b.sv'), file('rtl/fifo/a.sv')]);
    const fifo = next[0].children?.[0];

    expect(fifo?.children?.map((e) => e.name)).toEqual(['a.sv', 'b.sv']);
    expect(fifo?.hasChildren).toBe(true);
  });

  it('records an empty directory as loaded but childless', () => {
    const next = attachChildren([dir('run')], 'run', []);

    expect(next[0].children).toEqual([]);
    expect(next[0].hasChildren).toBe(false);
  });

  it('changes nothing when the directory is not in the tree', () => {
    // A listing can land after its parent was collapsed away; grafting it
    // somewhere arbitrary would invent nodes the server never reported.
    const tree = [dir('rtl')];
    expect(attachChildren(tree, 'design/sub', [file('design/sub/a.sv')])).toBe(tree);
  });

  it('leaves siblings and unloaded branches untouched', () => {
    const tree = [dir('rtl', [dir('rtl/fifo')]), dir('fv')];
    const next = attachChildren(tree, 'rtl/fifo', [file('rtl/fifo/a.sv')]);

    expect(next[1]).toBe(tree[1]);
    expect(next[0].children?.[0].children).toHaveLength(1);
  });

  it('keeps a grafted subtree patchable by the change socket', () => {
    const tree = attachChildren([dir('rtl')], 'rtl', [file('rtl/a.sv')]);
    const patched = applyChangeToTree(tree, change('created', 'rtl/b.sv'), '');

    expect(patched[0].children?.map((e) => e.name)).toEqual(['a.sv', 'b.sv']);
  });
});

describe('loadedDirectories', () => {
  it('lists only the directories whose children were fetched', () => {
    const tree = [dir('rtl', [dir('rtl/fifo', [file('rtl/fifo/a.sv')]), dir('rtl/arb')]), dir('fv')];

    expect(loadedDirectories(tree)).toEqual(['rtl', 'rtl/fifo']);
  });
});
