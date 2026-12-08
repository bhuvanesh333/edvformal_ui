/**
 * The project directory as the server sees it.
 *
 * Deliberately separate from `SourceFile`: that models the elaborated design
 * database, while this models what is actually on disk under the project root
 * (`props/`, `design/`, `run/`, and everything the tools write).
 */
export interface WorkspaceFileNode {
  readonly name: string;
  /** POSIX path relative to the project root; '' is the root itself. */
  readonly path: string;
  readonly isDirectory: boolean;
  readonly sizeBytes?: number;
  readonly modifiedAt?: string;
  /** Directories only: whether expanding will yield anything. */
  readonly hasChildren?: boolean;
  readonly children?: readonly WorkspaceFileNode[];
}

export interface WorkspaceDirectory {
  /** Directory that was listed, relative to the project root. */
  readonly path: string;
  readonly entries: readonly WorkspaceFileNode[];
  /** The server's node cap cut this listing short. */
  readonly truncated: boolean;
}

export type FileChangeKind = 'created' | 'modified' | 'deleted';

export interface WorkspaceFileChange {
  readonly kind: FileChangeKind;
  readonly path: string;
  readonly isDirectory: boolean;
}

/**
 * What a watcher reports.
 *
 * `resync` means the client fell behind and its delta stream has a hole — the
 * affected directory must be refetched rather than patched. `degraded` means the
 * server fell back to polling, so updates are slower but not lost.
 */
export type WorkspaceWatchEvent =
  | {
      readonly type: 'ready';
      readonly path: string;
      readonly degraded: boolean;
    }
  | {
      readonly type: 'changes';
      readonly seq: number;
      readonly changes: readonly WorkspaceFileChange[];
    }
  | { readonly type: 'resync'; readonly seq: number; readonly reason: string }
  | { readonly type: 'error'; readonly code: string; readonly message: string }
  | { readonly type: 'closed' };

/** Directory containing `path`, or '' when it sits at the project root. */
export const parentPath = (path: string): string => {
  const index = path.lastIndexOf('/');
  return index === -1 ? '' : path.slice(0, index);
};

/** True when `path` is inside `directory` (at any depth). */
export const isUnder = (path: string, directory: string): boolean =>
  directory === '' ? true : path === directory || path.startsWith(`${directory}/`);

/**
 * Apply one change to a listing of `directory`.
 *
 * Only changes to direct children can be applied in place: a create deeper in the
 * tree tells us nothing about entries we have not fetched. Returns the same array
 * reference when nothing applies, so React can skip the re-render.
 */
export function applyChange(
  directory: string,
  entries: readonly WorkspaceFileNode[],
  change: WorkspaceFileChange,
): readonly WorkspaceFileNode[] {
  if (parentPath(change.path) !== directory) return entries;

  const index = entries.findIndex((entry) => entry.path === change.path);

  if (change.kind === 'deleted') {
    return index === -1 ? entries : entries.filter((_, i) => i !== index);
  }

  // A modification to something we already list changes only its metadata, which
  // the next fetch will pick up; re-sorting here would make the tree jump.
  if (index !== -1) return entries;

  const created: WorkspaceFileNode = {
    name: change.path.slice(change.path.lastIndexOf('/') + 1),
    path: change.path,
    isDirectory: change.isDirectory,
    hasChildren: change.isDirectory ? false : undefined,
  };
  return sortEntries([...entries, created]);
}

/**
 * Apply one change anywhere in a nested listing.
 *
 * Walks to the directory that owns `change.path` and applies it there, so a tree
 * fetched with `depth > 1` can be patched without refetching. Returns the same
 * reference when nothing applies.
 */
export function applyChangeToTree(
  entries: readonly WorkspaceFileNode[],
  change: WorkspaceFileChange,
  directory = '',
): readonly WorkspaceFileNode[] {
  const parent = parentPath(change.path);

  if (parent === directory) return applyChange(directory, entries, change);
  if (!isUnder(parent, directory)) return entries;

  let changed = false;
  const next = entries.map((entry) => {
    if (!entry.isDirectory || !entry.children || !isUnder(parent, entry.path)) return entry;

    const children = applyChangeToTree(entry.children, change, entry.path);
    if (children === entry.children) return entry;

    changed = true;
    return { ...entry, children, hasChildren: children.length > 0 };
  });

  return changed ? next : entries;
}

/**
 * Graft a freshly listed directory's children onto a loaded tree.
 *
 * The explorer lists lazily — `depth=1` per level, the way the server's
 * contract describes — but keeps everything in the *root* cache entry rather
 * than one entry per directory. One entry means one change socket keeps the
 * whole visible tree live (`applyChangeToTree` walks into loaded children), and
 * expanding a folder never disturbs what is already open.
 *
 * Returns the same reference when `directory` is not in the tree, so a listing
 * that arrives after its parent was collapsed away changes nothing.
 */
export function attachChildren(
  entries: readonly WorkspaceFileNode[],
  directory: string,
  children: readonly WorkspaceFileNode[],
): readonly WorkspaceFileNode[] {
  if (directory === '') return sortEntries(children);

  let changed = false;
  const next = entries.map((entry) => {
    if (!entry.isDirectory || !isUnder(directory, entry.path)) return entry;

    if (entry.path === directory) {
      changed = true;
      const sorted = sortEntries(children);
      return { ...entry, children: sorted, hasChildren: sorted.length > 0 };
    }

    if (!entry.children) return entry;
    const grafted = attachChildren(entry.children, directory, children);
    if (grafted === entry.children) return entry;

    changed = true;
    return { ...entry, children: grafted };
  });

  return changed ? next : entries;
}

/** Every directory in the tree whose children are already loaded. */
export function loadedDirectories(entries: readonly WorkspaceFileNode[]): readonly string[] {
  const loaded: string[] = [];

  const walk = (nodes: readonly WorkspaceFileNode[]): void => {
    for (const node of nodes) {
      if (!node.isDirectory || !node.children) continue;
      loaded.push(node.path);
      walk(node.children);
    }
  };

  walk(entries);
  return loaded;
}

/** Directories first, then files, each case-insensitively alphabetical — the
 * server's order, mirrored so inserted nodes land in the right place. */
export const sortEntries = (entries: readonly WorkspaceFileNode[]): readonly WorkspaceFileNode[] =>
  [...entries].sort((a, b) => {
    if (a.isDirectory !== b.isDirectory) return a.isDirectory ? -1 : 1;
    return a.name.toLowerCase().localeCompare(b.name.toLowerCase());
  });
