import type { HierarchyNode, Project, SourceFile } from '@core/domain/models';
import type { ProjectRepository } from '@core/ports';
import type { Result } from '@core/result/Result';
import type { HttpClient } from './HttpClient';

/** REST implementation of `ProjectRepository` against edvformal_server. */
export class HttpProjectRepository implements ProjectRepository {
  constructor(private readonly http: HttpClient) {}

  getCurrent(): Promise<Result<Project>> {
    return this.http.get<Project>('/project');
  }

  listSourceFiles(): Promise<Result<readonly SourceFile[]>> {
    return this.http.get<readonly SourceFile[]>('/project/files');
  }

  getHierarchy(): Promise<Result<readonly HierarchyNode[]>> {
    return this.http.get<readonly HierarchyNode[]>('/project/hierarchy');
  }

  readFile(path: string): Promise<Result<string>> {
    return this.http.getText(`/project/file?path=${encodeURIComponent(path)}`);
  }

  writeFile(path: string, contents: string): Promise<Result<void>> {
    return this.http.put<void>('/project/file', { path, contents });
  }

  addFiles(paths: readonly string[]): Promise<Result<readonly SourceFile[]>> {
    return this.http.post<readonly SourceFile[]>('/project/files', { paths });
  }

  addDirectory(directory: string): Promise<Result<readonly SourceFile[]>> {
    return this.http.post<readonly SourceFile[]>('/project/directories', {
      directory,
    });
  }

  reanalyze(): Promise<Result<readonly SourceFile[]>> {
    return this.http.post<readonly SourceFile[]>('/project/reanalyze');
  }

  loadFromSby(sbyPath: string, sbyText: string): Promise<Result<Project>> {
    return this.http.post<Project>('/project/load-sby', {
      path: sbyPath,
      contents: sbyText,
    });
  }
}
