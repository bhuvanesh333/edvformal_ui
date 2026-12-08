import type {
  CreateProjectRequest,
  CreateWorkspaceRequest,
  ProjectSummary,
  Workspace,
} from '../domain/models';
import type { Result } from '../result/Result';

/**
 * Port: workspace lifecycle, and the projects scaffolded inside a workspace.
 *
 * Implemented by `MockWorkspaceRepository` (in-memory) and by
 * `HttpWorkspaceRepository` against edvformal_server's `/workspaces` API.
 */
export interface WorkspaceRepository {
  listRecent(): Promise<Result<readonly Workspace[]>>;
  create(request: CreateWorkspaceRequest): Promise<Result<Workspace>>;
  open(workspaceId: string): Promise<Result<Workspace>>;
  /** Open a workspace by absolute path, used by the launcher's recent list. */
  openByPath(path: string): Promise<Result<Workspace>>;

  listProjects(workspaceId: string): Promise<Result<readonly ProjectSummary[]>>;
  /** Create a project directory inside a workspace (server lays out props/design/run). */
  createProject(workspaceId: string, request: CreateProjectRequest): Promise<Result<ProjectSummary>>;
  /** Archive a project — its directory (and proof results) are left on disk. */
  deleteProject(projectId: string): Promise<Result<void>>;
}
