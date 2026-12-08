import type { WorkspaceDirectory, WorkspaceFileNode } from '@core/domain/models';
import { sortEntries } from '@core/domain/models';
import type { Unsubscribe, WorkspaceFilesPort, WorkspaceWatchListener } from '@core/ports';
import { conflict, err, notFound, ok, type Result } from '@core/result/Result';
import { SEED_FILE_CONTENTS, SEED_SOURCE_FILES } from './seed/projectSeed';
import { simulate } from './latency';

/**
 * In-memory project tree, built from the same seed the project repository
 * serves, so `VITE_DATA_SOURCE=mock` gives an explorer whose files actually
 * open: every leaf resolves through `ProjectRepository.readFile`, which keys
 * seeded contents by basename.
 *
 * Two extra directories mirror the layout edvformal_server scaffolds
 * (`run/` for the `.sby`, `logs/` for tool output) so the shape of a real
 * project is visible without a server.
 */
const EXTRA_FILES: readonly { path: string; sizeBytes: number }[] = [
  { path: 'run/soc_top.sby', sizeBytes: 214 },
  { path: 'logs/analyze.log', sizeBytes: 18_402 },
];

const MOCK_CHANGE_DELAY_MS = 1500;

/** `directory path -> immediate children`, derived once from the seed. */
function buildTree(): Map<string, WorkspaceFileNode[]> {
  const children = new Map<string, WorkspaceFileNode[]>([['', []]]);

  const ensureDirectory = (path: string): void => {
    if (children.has(path)) return;
    children.set(path, []);

    const parent = path.includes('/') ? path.slice(0, path.lastIndexOf('/')) : '';
    ensureDirectory(parent);
    children.get(parent)?.push({
      name: path.slice(path.lastIndexOf('/') + 1),
      path,
      isDirectory: true,
      hasChildren: true,
    });
  };

  const addFile = (path: string, sizeBytes: number): void => {
    const parent = path.includes('/') ? path.slice(0, path.lastIndexOf('/')) : '';
    ensureDirectory(parent);
    children.get(parent)?.push({
      name: path.slice(path.lastIndexOf('/') + 1),
      path,
      isDirectory: false,
      sizeBytes,
    });
  };

  ensureDirectory('design');
  for (const file of SEED_SOURCE_FILES) addFile(file.path, file.sizeBytes);
  for (const extra of EXTRA_FILES) addFile(extra.path, extra.sizeBytes);

  return children;
}

const TREE = buildTree();

const parentOf = (path: string): string => (path.includes('/') ? path.slice(0, path.lastIndexOf('/')) : '');
const nameOf = (path: string): string => path.slice(path.lastIndexOf('/') + 1);
const joinMockPath = (dir: string, name: string): string => (dir ? `${dir}/${name}` : name);

/** Move a directory's own children-map entry (and its descendants') under a new path. */
function reparentChildren(oldPath: string, newPath: string): void {
  for (const key of [...TREE.keys()]) {
    if (key !== oldPath && !key.startsWith(`${oldPath}/`)) continue;
    const rest = key.slice(oldPath.length);
    const nextKey = `${newPath}${rest}`;
    const children = TREE.get(key) ?? [];
    TREE.delete(key);
    TREE.set(
      nextKey,
      children.map((child) => ({
        ...child,
        path: `${newPath}${child.path.slice(oldPath.length)}`,
      })),
    );
  }
}

/** Deep-copy a directory's children-map entries under a new path. */
function copySubtree(oldPath: string, newPath: string): void {
  for (const key of [...TREE.keys()]) {
    if (key !== oldPath && !key.startsWith(`${oldPath}/`)) continue;
    const rest = key.slice(oldPath.length);
    const nextKey = `${newPath}${rest}`;
    const children = TREE.get(key) ?? [];
    TREE.set(
      nextKey,
      children.map((child) => ({
        ...child,
        path: `${newPath}${child.path.slice(oldPath.length)}`,
      })),
    );
  }
}

/** Contents of files created at runtime — the seed itself stays read-only. */
const CREATED_FILE_CONTENTS = new Map<string, string>();

export class MockWorkspaceFilesAdapter implements WorkspaceFilesPort {
  async listDirectory(_projectId: string, path = '', depth = 1): Promise<Result<WorkspaceDirectory>> {
    const entries = TREE.get(path);
    if (!entries) return simulate(err(notFound(`Directory "${path}"`)));

    const expanded = depth > 1 ? entries.map((entry) => this.expand(entry, depth - 1)) : entries;
    return simulate(ok({ path, entries: sortEntries(expanded), truncated: false }));
  }

  async readFile(_projectId: string, path: string): Promise<Result<string>> {
    // Same lookup `MockProjectRepository.readFile` uses: contents are seeded by
    // basename, so a tree node's full path still resolves.
    const basename = path.replace(/.*\//, '');
    const text = CREATED_FILE_CONTENTS.get(path) ?? SEED_FILE_CONTENTS[basename] ?? SEED_FILE_CONTENTS[path];
    if (text === undefined) return simulate(err(notFound(`File "${path}"`)));
    return simulate(ok(text));
  }

  async writeFile(_projectId: string, path: string, content: string): Promise<Result<string>> {
    const basename = path.replace(/.*\//, '');
    const exists =
      CREATED_FILE_CONTENTS.has(path) ||
      SEED_FILE_CONTENTS[basename] !== undefined ||
      SEED_FILE_CONTENTS[path] !== undefined;
    if (!exists) return simulate(err(notFound(`File "${path}"`)));

    CREATED_FILE_CONTENTS.set(path, content);
    return simulate(ok(content));
  }

  async createEntry(
    _projectId: string,
    path: string,
    options?: { isDirectory?: boolean; content?: string },
  ): Promise<Result<WorkspaceFileNode>> {
    const parent = parentOf(path);
    const siblings = TREE.get(parent);
    if (!siblings) return simulate(err(notFound(`Directory "${parent}"`)));
    if (siblings.some((entry) => entry.path === path)) {
      return simulate(err(conflict(`'${nameOf(path)}' already exists.`)));
    }

    const isDirectory = options?.isDirectory ?? false;
    const entry: WorkspaceFileNode = isDirectory
      ? { name: nameOf(path), path, isDirectory: true, hasChildren: false }
      : {
          name: nameOf(path),
          path,
          isDirectory: false,
          sizeBytes: (options?.content ?? '').length,
        };

    siblings.push(entry);
    if (isDirectory) TREE.set(path, []);
    if (!isDirectory && options?.content !== undefined) {
      CREATED_FILE_CONTENTS.set(path, options.content);
    }
    return simulate(ok(entry));
  }

  async moveEntry(_projectId: string, path: string, newPath: string): Promise<Result<WorkspaceFileNode>> {
    const parent = parentOf(path);
    const siblings = TREE.get(parent);
    const index = siblings?.findIndex((entry) => entry.path === path) ?? -1;
    if (!siblings || index === -1) return simulate(err(notFound(`Path "${path}"`)));

    const destParent = parentOf(newPath);
    const destSiblings = TREE.get(destParent);
    if (!destSiblings) return simulate(err(notFound(`Directory "${destParent}"`)));
    if (destSiblings.some((entry) => entry.path === newPath)) {
      return simulate(err(conflict(`'${nameOf(newPath)}' already exists.`)));
    }

    const [moved] = siblings.splice(index, 1);
    const updated: WorkspaceFileNode = {
      ...moved,
      name: nameOf(newPath),
      path: newPath,
    };
    destSiblings.push(updated);
    if (moved.isDirectory) reparentChildren(path, newPath);
    return simulate(ok(updated));
  }

  async copyEntry(_projectId: string, path: string, newPath: string): Promise<Result<WorkspaceFileNode>> {
    const parent = parentOf(path);
    const source = TREE.get(parent)?.find((entry) => entry.path === path);
    if (!source) return simulate(err(notFound(`Path "${path}"`)));

    const destParent = parentOf(newPath);
    const destSiblings = TREE.get(destParent);
    if (!destSiblings) return simulate(err(notFound(`Directory "${destParent}"`)));
    if (destSiblings.some((entry) => entry.path === newPath)) {
      return simulate(err(conflict(`'${nameOf(newPath)}' already exists.`)));
    }

    const copy: WorkspaceFileNode = {
      ...source,
      name: nameOf(newPath),
      path: newPath,
    };
    destSiblings.push(copy);
    if (source.isDirectory) copySubtree(path, newPath);
    return simulate(ok(copy));
  }

  async deleteEntry(_projectId: string, path: string): Promise<Result<void>> {
    if (!path) return simulate(err(notFound('Path ""')));
    const parent = parentOf(path);
    const siblings = TREE.get(parent);
    const index = siblings?.findIndex((entry) => entry.path === path) ?? -1;
    if (!siblings || index === -1) return simulate(err(notFound(`Path "${path}"`)));

    const [removed] = siblings.splice(index, 1);
    if (removed.isDirectory) {
      for (const key of [...TREE.keys()]) {
        if (key === path || key.startsWith(`${path}/`)) TREE.delete(key);
      }
    }
    return simulate(ok(undefined));
  }

  async importFiles(
    _projectId: string,
    targetDir: string,
    files: readonly File[],
  ): Promise<Result<readonly WorkspaceFileNode[]>> {
    const siblings = TREE.get(targetDir);
    if (!siblings) return simulate(err(notFound(`Directory "${targetDir}"`)));

    // No zip library in the mock adapter: a `.zip` lands as one opaque entry
    // rather than being extracted, unlike the real server.
    const created: WorkspaceFileNode[] = [];
    for (const file of files) {
      const path = joinMockPath(targetDir, file.name);
      const existing = siblings.findIndex((entry) => entry.path === path);
      const entry: WorkspaceFileNode = {
        name: file.name,
        path,
        isDirectory: false,
        sizeBytes: file.size,
      };

      if (existing >= 0) siblings[existing] = entry;
      else siblings.push(entry);

      if (!file.name.toLowerCase().endsWith('.zip')) {
        CREATED_FILE_CONTENTS.set(path, await file.text());
      }
      created.push(entry);
    }
    return simulate(ok(created));
  }

  watch(_projectId: string, path: string, listener: WorkspaceWatchListener): Unsubscribe {
    listener({ type: 'ready', path, degraded: false });

    // One synthetic change, enough to exercise the live-update path with no
    // server. It lands in `logs/`, which is where a real run writes.
    const timer = setTimeout(() => {
      listener({
        type: 'changes',
        seq: 1,
        changes: [{ kind: 'created', path: 'logs/proof.log', isDirectory: false }],
      });
    }, MOCK_CHANGE_DELAY_MS);

    return () => clearTimeout(timer);
  }

  private expand(entry: WorkspaceFileNode, depth: number): WorkspaceFileNode {
    if (!entry.isDirectory) return entry;
    const children = TREE.get(entry.path) ?? [];
    return {
      ...entry,
      children: sortEntries(depth > 1 ? children.map((child) => this.expand(child, depth - 1)) : children),
    };
  }
}
