import type { WorkspaceDirectory, WorkspaceFileNode } from '@core/domain/models';
import type { Unsubscribe, WorkspaceFilesPort, WorkspaceWatchListener } from '@core/ports';
import { mapResult, type Result } from '@core/result/Result';
import { resolveWebSocketUrl, WorkspaceFilesSocket } from '../../websocket';
import type { HttpClient } from './HttpClient';

/** Server payloads use snake_case; the domain model does not. */
interface ServerFileNode {
  readonly name: string;
  readonly path: string;
  readonly is_directory: boolean;
  readonly size: number | null;
  readonly modified_at: string | null;
  readonly has_children: boolean | null;
  readonly children: readonly ServerFileNode[] | null;
}

interface ServerDirectoryListing {
  readonly path: string;
  readonly entries: readonly ServerFileNode[];
  readonly truncated: boolean;
}

interface ServerFileContent {
  readonly path: string;
  readonly content: string;
  readonly truncated: boolean;
}

const toNode = (node: ServerFileNode): WorkspaceFileNode => ({
  name: node.name,
  path: node.path,
  isDirectory: node.is_directory,
  ...(node.size === null ? {} : { sizeBytes: node.size }),
  ...(node.modified_at === null ? {} : { modifiedAt: node.modified_at }),
  ...(node.has_children === null ? {} : { hasChildren: node.has_children }),
  ...(node.children ? { children: node.children.map(toNode) } : {}),
});

/**
 * REST + WebSocket implementation of `WorkspaceFilesPort` against edvformal_server.
 *
 * `GET /projects/{id}/files` lists one directory; `WS /projects/{id}/files/watch`
 * streams deltas for it. Both use `apiBaseUrl`: the endpoints share a prefix on the
 * server, so configuring them separately would only create a way to get them out of
 * step.
 */
export class HttpWorkspaceFilesAdapter implements WorkspaceFilesPort {
  constructor(
    private readonly http: HttpClient,
    private readonly apiBaseUrl: string,
  ) {}

  async listDirectory(projectId: string, path = '', depth = 1): Promise<Result<WorkspaceDirectory>> {
    const query = new URLSearchParams({ depth: String(depth) });
    if (path) query.set('path', path);

    const response = await this.http.get<ServerDirectoryListing>(
      `/projects/${encodeURIComponent(projectId)}/files?${query.toString()}`,
    );

    return mapResult(response, (listing) => ({
      path: listing.path,
      entries: listing.entries.map(toNode),
      truncated: listing.truncated,
    }));
  }

  async readFile(projectId: string, path: string): Promise<Result<string>> {
    const query = new URLSearchParams({ path });
    const response = await this.http.get<ServerFileContent>(
      `/projects/${encodeURIComponent(projectId)}/files/content?${query.toString()}`,
    );
    return mapResult(response, (file) => file.content);
  }

  async writeFile(projectId: string, path: string, content: string): Promise<Result<string>> {
    const response = await this.http.put<ServerFileContent>(
      `/projects/${encodeURIComponent(projectId)}/files/content`,
      { path, content },
    );
    return mapResult(response, (file) => file.content);
  }

  async createEntry(
    projectId: string,
    path: string,
    options?: { isDirectory?: boolean; content?: string },
  ): Promise<Result<WorkspaceFileNode>> {
    const response = await this.http.post<ServerFileNode>(
      `/projects/${encodeURIComponent(projectId)}/files`,
      {
        path,
        is_directory: options?.isDirectory ?? false,
        content: options?.content ?? null,
      },
    );
    return mapResult(response, toNode);
  }

  async moveEntry(projectId: string, path: string, newPath: string): Promise<Result<WorkspaceFileNode>> {
    const response = await this.http.post<ServerFileNode>(
      `/projects/${encodeURIComponent(projectId)}/files/move`,
      { path, new_path: newPath },
    );
    return mapResult(response, toNode);
  }

  async copyEntry(projectId: string, path: string, newPath: string): Promise<Result<WorkspaceFileNode>> {
    const response = await this.http.post<ServerFileNode>(
      `/projects/${encodeURIComponent(projectId)}/files/copy`,
      { path, new_path: newPath },
    );
    return mapResult(response, toNode);
  }

  async importFiles(
    projectId: string,
    targetDir: string,
    files: readonly File[],
  ): Promise<Result<readonly WorkspaceFileNode[]>> {
    const form = new FormData();
    form.set('path', targetDir);
    for (const file of files) form.append('files', file, file.name);

    const response = await this.http.postForm<ServerFileNode[]>(
      `/projects/${encodeURIComponent(projectId)}/files/upload`,
      form,
    );
    return mapResult(response, (nodes) => nodes.map(toNode));
  }

  async deleteEntry(projectId: string, path: string): Promise<Result<void>> {
    const query = new URLSearchParams({ path });
    return this.http.delete<void>(`/projects/${encodeURIComponent(projectId)}/files?${query.toString()}`);
  }

  watch(projectId: string, path: string, listener: WorkspaceWatchListener): Unsubscribe {
    const query = new URLSearchParams();
    if (path) query.set('path', path);

    const url = resolveWebSocketUrl(
      this.apiBaseUrl,
      `/projects/${encodeURIComponent(projectId)}/files/watch`,
      query,
    );

    const socket = new WorkspaceFilesSocket(url, listener);
    socket.connect();
    return () => socket.close();
  }
}
