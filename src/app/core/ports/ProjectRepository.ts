import type { HierarchyNode, Project, SourceFile } from '../domain/models';
import type { Result } from '../result/Result';

/** Port: the elaborated design database (project, sources, hierarchy). */
export interface ProjectRepository {
  getCurrent(): Promise<Result<Project>>;
  listSourceFiles(): Promise<Result<readonly SourceFile[]>>;
  getHierarchy(): Promise<Result<readonly HierarchyNode[]>>;

  /** Read a source file's text. */
  readFile(path: string): Promise<Result<string>>;
  /** Persist edited source text. */
  writeFile(path: string, contents: string): Promise<Result<void>>;

  addFiles(paths: readonly string[]): Promise<Result<readonly SourceFile[]>>;
  addDirectory(directory: string): Promise<Result<readonly SourceFile[]>>;
  reanalyze(): Promise<Result<readonly SourceFile[]>>;

  /** Replace the project database from a parsed `.sby` file. */
  loadFromSby(sbyPath: string, sbyText: string): Promise<Result<Project>>;
}
