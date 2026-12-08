import type { WorkspaceDirectory, WorkspaceFileNode, WorkspaceWatchEvent } from '../domain/models';
import type { Result } from '../result/Result';

/** Callback invoked for every watch event, in arrival order. */
export type WorkspaceWatchListener = (event: WorkspaceWatchEvent) => void;

/** Stops a watch and releases the underlying socket. */
export type Unsubscribe = () => void;

/**
 * Port: the project directory on the server.
 *
 * Listing and watching are split the way the server splits them — REST for
 * directory contents (cacheable, retryable, lazy per level) and a socket for
 * change deltas — so a busy proof run does not re-send the whole tree.
 */
export interface WorkspaceFilesPort {
  /**
   * List one directory of a project.
   *
   * @param path  Directory relative to the project root; '' is the root.
   * @param depth Levels to expand eagerly. Default 1: children are fetched when
   *              a folder is expanded.
   */
  listDirectory(projectId: string, path?: string, depth?: number): Promise<Result<WorkspaceDirectory>>;

  /**
   * Read one file's text content.
   *
   * @param path File relative to the project root.
   */
  readFile(projectId: string, path: string): Promise<Result<string>>;

  /**
   * Overwrite an existing file's text content — the Explorer's "Save".
   *
   * @param path File relative to the project root; must already exist.
   */
  writeFile(projectId: string, path: string, content: string): Promise<Result<string>>;

  /**
   * Create a file or directory.
   *
   * @param path Path of the new entry, relative to the project root.
   */
  createEntry(
    projectId: string,
    path: string,
    options?: { isDirectory?: boolean; content?: string },
  ): Promise<Result<WorkspaceFileNode>>;

  /** Rename or move an existing entry to `newPath` (same operation either way). */
  moveEntry(projectId: string, path: string, newPath: string): Promise<Result<WorkspaceFileNode>>;

  /** Copy an entry (file or directory tree) to `newPath`. */
  copyEntry(projectId: string, path: string, newPath: string): Promise<Result<WorkspaceFileNode>>;

  /** Delete a file or directory (recursively). */
  deleteEntry(projectId: string, path: string): Promise<Result<void>>;

  /**
   * Import files into a directory — a `.zip` is extracted server-side.
   *
   * @param targetDir Directory the files land in, relative to the project root.
   */
  importFiles(
    projectId: string,
    targetDir: string,
    files: readonly File[],
  ): Promise<Result<readonly WorkspaceFileNode[]>>;

  /** Subscribe to change deltas for a subtree. */
  watch(projectId: string, path: string, listener: WorkspaceWatchListener): Unsubscribe;
}
