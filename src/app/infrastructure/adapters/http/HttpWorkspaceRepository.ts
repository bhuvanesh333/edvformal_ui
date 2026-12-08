import type {
  CreateProjectRequest,
  CreateWorkspaceRequest,
  ProjectSummary,
  Workspace,
} from '@core/domain/models';
import type { WorkspaceRepository } from '@core/ports';
import type { Result } from '@core/result/Result';
import type { HttpClient } from './HttpClient';

/** Server payloads use snake_case; the domain model does not. */
interface ServerWorkspace {
  readonly id: string;
  readonly name: string;
  readonly directory_name: string;
  readonly slug: string;
  readonly description: string | null;
  readonly path: string;
  readonly owner_id: string;
  readonly project_count: number;
  readonly created_at: string;
  readonly updated_at: string;
}

interface ServerProject {
  readonly id: string;
  readonly name: string;
  readonly directory_name: string;
  readonly slug: string;
  readonly description: string | null;
  readonly status: 'draft' | 'active' | 'archived';
  readonly top_module: string | null;
  readonly path: string;
  readonly workspace_id: string;
  readonly owner_id: string;
  readonly size_bytes: number;
  readonly created_at: string;
  readonly updated_at: string;
}

interface ServerPage<T> {
  readonly items: readonly T[];
  readonly total: number;
}

/**
 * The server has no concept of "recently opened" or a design's top module — a
 * workspace is just a directory. Those fields exist on `Workspace` for the
 * launcher's card UI; until the server tracks them, they get a neutral default
 * rather than a fake value, and `lastOpenedAt` uses `updated_at` as the closest
 * real proxy for recency.
 */
const toWorkspace = (server: ServerWorkspace): Workspace => ({
  id: server.id,
  name: server.name,
  path: server.path,
  topModule: '',
  mode: 'bmc',
  fileCount: 0,
  projectCount: server.project_count,
  lastOpenedAt: server.updated_at,
});

const toProjectSummary = (server: ServerProject): ProjectSummary => ({
  id: server.id,
  name: server.name,
  directoryName: server.directory_name,
  slug: server.slug,
  description: server.description,
  status: server.status,
  topModule: server.top_module,
  path: server.path,
  workspaceId: server.workspace_id,
  updatedAt: server.updated_at,
  sizeBytes: server.size_bytes,
});

/**
 * REST implementation of `WorkspaceRepository` against edvformal_server.
 *
 * Workspace routes are action-shaped rather than plain CRUD, matching the
 * server's own contract: `GET /workspaces/recent`, `POST /workspaces/new`, and
 * `POST /workspaces/open` (by id or by an absolute path). `POST
 * /workspaces/{id}/projects` scaffolds a project (`props/`, `design/`, `run/`,
 * `run/<project>.sby`) inside a workspace. Naming, uniqueness and path
 * containment are all enforced server-side — this adapter only translates the
 * wire shape.
 */
export class HttpWorkspaceRepository implements WorkspaceRepository {
  constructor(private readonly http: HttpClient) {}

  async listRecent(): Promise<Result<readonly Workspace[]>> {
    const response = await this.http.get<readonly ServerWorkspace[]>('/workspaces/recent');
    if (!response.ok) return response;
    return { ok: true, value: response.value.map(toWorkspace) };
  }

  async create(request: CreateWorkspaceRequest): Promise<Result<Workspace>> {
    const response = await this.http.post<ServerWorkspace>('/workspaces/new', {
      name: request.name,
    });
    if (!response.ok) return response;
    return { ok: true, value: toWorkspace(response.value) };
  }

  async open(workspaceId: string): Promise<Result<Workspace>> {
    const response = await this.http.post<ServerWorkspace>('/workspaces/open', {
      id: workspaceId,
    });
    if (!response.ok) return response;
    return { ok: true, value: toWorkspace(response.value) };
  }

  async openByPath(path: string): Promise<Result<Workspace>> {
    const response = await this.http.post<ServerWorkspace>('/workspaces/open', {
      path,
    });
    if (!response.ok) return response;
    return { ok: true, value: toWorkspace(response.value) };
  }

  async listProjects(workspaceId: string): Promise<Result<readonly ProjectSummary[]>> {
    const response = await this.http.get<ServerPage<ServerProject>>(
      `/workspaces/${encodeURIComponent(workspaceId)}/projects`,
    );
    if (!response.ok) return response;
    return { ok: true, value: response.value.items.map(toProjectSummary) };
  }

  async createProject(workspaceId: string, request: CreateProjectRequest): Promise<Result<ProjectSummary>> {
    const response = await this.http.post<ServerProject>(
      `/workspaces/${encodeURIComponent(workspaceId)}/projects`,
      {
        name: request.name,
        ...(request.description ? { description: request.description } : {}),
        ...(request.topModule ? { top_module: request.topModule } : {}),
      },
    );
    if (!response.ok) return response;
    return { ok: true, value: toProjectSummary(response.value) };
  }

  async deleteProject(projectId: string): Promise<Result<void>> {
    return this.http.delete<void>(`/projects/${encodeURIComponent(projectId)}`);
  }
}
