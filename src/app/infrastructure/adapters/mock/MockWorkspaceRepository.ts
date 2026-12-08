import type {
  CreateProjectRequest,
  CreateWorkspaceRequest,
  ProjectSummary,
  Workspace,
} from '@core/domain/models';
import { resolveWorkspacePath, toWorkspaceSlug } from '@core/domain/models';
import type { WorkspaceRepository } from '@core/ports';
import { conflict, err, notFound, ok, type Result } from '@core/result/Result';
import { simulate } from './latency';
import { SEED_WORKSPACES } from './seed';

/**
 * Where mock workspaces live.
 *
 * Stands in for the server's `EDVF_WORKSPACE_ROOT`: the root is the server's to
 * choose, so the mock picks one too rather than taking a path from the UI.
 */
const MOCK_WORKSPACE_ROOT = '/home/eda/workspaces';

export class MockWorkspaceRepository implements WorkspaceRepository {
  private workspaces: Workspace[] = [...SEED_WORKSPACES];
  private projectsByWorkspace = new Map<string, ProjectSummary[]>();

  async listRecent(): Promise<Result<readonly Workspace[]>> {
    const sorted = [...this.workspaces].sort((a, b) => b.lastOpenedAt.localeCompare(a.lastOpenedAt));
    return simulate(ok(sorted));
  }

  async create(request: CreateWorkspaceRequest): Promise<Result<Workspace>> {
    const slug = toWorkspaceSlug(request.name);
    const created: Workspace = {
      id: `ws-${slug}-${this.workspaces.length + 1}`,
      name: slug,
      path: resolveWorkspacePath(MOCK_WORKSPACE_ROOT, request.name),
      topModule: request.topModule ?? '',
      mode: 'prove',
      // A fresh workspace holds the scaffold and nothing else.
      fileCount: 0,
      projectCount: 0,
      lastOpenedAt: new Date().toISOString(),
    };

    this.workspaces = [created, ...this.workspaces.filter((w) => w.path !== created.path)];
    return simulate(ok(created), 260);
  }

  async open(workspaceId: string): Promise<Result<Workspace>> {
    const found = this.workspaces.find((w) => w.id === workspaceId);
    if (!found) return simulate(err(notFound(`Workspace "${workspaceId}"`)));
    return this.touch(found);
  }

  async openByPath(path: string): Promise<Result<Workspace>> {
    const found = this.workspaces.find((w) => w.path === path);
    if (!found) return simulate(err(notFound(`Workspace at "${path}"`)));
    return this.touch(found);
  }

  private async touch(workspace: Workspace): Promise<Result<Workspace>> {
    const updated: Workspace = {
      ...workspace,
      lastOpenedAt: new Date().toISOString(),
    };
    this.workspaces = this.workspaces.map((w) => (w.id === updated.id ? updated : w));
    return simulate(ok(updated));
  }

  async listProjects(workspaceId: string): Promise<Result<readonly ProjectSummary[]>> {
    return simulate(ok(this.projectsByWorkspace.get(workspaceId) ?? []));
  }

  async createProject(workspaceId: string, request: CreateProjectRequest): Promise<Result<ProjectSummary>> {
    const workspace = this.workspaces.find((w) => w.id === workspaceId);
    if (!workspace) return simulate(err(notFound(`Workspace "${workspaceId}"`)));

    const slug = toWorkspaceSlug(request.name);
    const existing = this.projectsByWorkspace.get(workspaceId) ?? [];
    if (existing.some((p) => p.slug === slug)) {
      return simulate(err(conflict(`Workspace already has a project named "${slug}"`)));
    }

    const created: ProjectSummary = {
      id: `proj-${slug}-${existing.length + 1}`,
      name: request.name.trim(),
      directoryName: slug,
      slug,
      description: request.description ?? null,
      status: 'draft',
      topModule: request.topModule ?? null,
      path: `${workspace.path}/${slug}`,
      workspaceId,
      updatedAt: new Date().toISOString(),
      sizeBytes: 0,
    };

    this.projectsByWorkspace.set(workspaceId, [...existing, created]);
    return simulate(ok(created), 260);
  }

  async deleteProject(projectId: string): Promise<Result<void>> {
    for (const [workspaceId, projects] of this.projectsByWorkspace) {
      if (!projects.some((p) => p.id === projectId)) continue;
      this.projectsByWorkspace.set(
        workspaceId,
        projects.filter((p) => p.id !== projectId),
      );
      return simulate(ok(undefined));
    }
    return simulate(err(notFound(`Project "${projectId}"`)));
  }
}
