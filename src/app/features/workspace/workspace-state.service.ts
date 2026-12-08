import { computed, Injectable, signal } from '@angular/core';
import { injectService, TOKENS } from '@core/di/providers';
import type {
  CreateProjectRequest,
  CreateWorkspaceRequest,
  ProjectSummary,
  Workspace,
} from '@core/domain/models';
import { domainError, err, type DomainError, type Result } from '@core/result/Result';

@Injectable({ providedIn: 'root' })
export class WorkspaceStateService {
  private readonly repository = injectService(TOKENS.WorkspaceRepository);
  private readonly recentState = signal<readonly Workspace[]>([]);
  private readonly workspaceState = signal<Workspace | null>(null);
  private readonly projectsState = signal<readonly ProjectSummary[]>([]);
  private readonly projectState = signal<ProjectSummary | null>(null);
  private readonly pendingState = signal(0);
  private readonly errorState = signal<DomainError | null>(null);
  private selectionVersion = 0;
  readonly recent = this.recentState.asReadonly();
  readonly workspace = this.workspaceState.asReadonly();
  readonly projects = this.projectsState.asReadonly();
  readonly project = this.projectState.asReadonly();
  readonly error = this.errorState.asReadonly();
  readonly loading = computed(() => this.pendingState() > 0);
  /**
   * Where the project wizard was opened from, or null while it is closed —
   * React's `projectSetupOrigin`. 'launcher' is a just-created (empty)
   * workspace; 'picker' is the project picker's "New project".
   */
  readonly setupOrigin = signal<'picker' | 'launcher' | null>(null);
  readonly bootStage = computed(() =>
    !this.workspace() ? 'launcher' : !this.project() ? 'project-picker' : 'ready',
  );

  async loadRecent(): Promise<Result<readonly Workspace[]>> {
    const result = await this.execute(() => this.repository.listRecent());
    if (result.ok) this.recentState.set(result.value);
    return result;
  }

  openByPath(path: string): Promise<Result<Workspace>> {
    return this.selectWorkspace(() => this.repository.openByPath(path));
  }

  createWorkspace(request: CreateWorkspaceRequest): Promise<Result<Workspace>> {
    return this.selectWorkspace(() => this.repository.create(request));
  }

  async loadProjects(): Promise<Result<readonly ProjectSummary[]>> {
    const workspace = this.workspace();
    if (!workspace) return err(domainError('VALIDATION_FAILED', 'Open a workspace first.'));
    const version = this.selectionVersion;
    const result = await this.execute(() => this.repository.listProjects(workspace.id));
    if (version === this.selectionVersion && result.ok) this.projectsState.set(result.value);
    return result;
  }

  async createProject(request: CreateProjectRequest): Promise<Result<ProjectSummary>> {
    const workspace = this.workspace();
    if (!workspace) return err(domainError('VALIDATION_FAILED', 'Open a workspace first.'));
    const version = this.selectionVersion;
    const result = await this.execute(() => this.repository.createProject(workspace.id, request));
    if (version === this.selectionVersion && result.ok) {
      this.projectsState.update((items) => [...items, result.value]);
    }
    return result;
  }

  async deleteProject(project: ProjectSummary): Promise<Result<void>> {
    const workspace = this.workspace();
    if (!workspace || project.workspaceId !== workspace.id)
      return err(domainError('VALIDATION_FAILED', 'Project belongs to a different workspace.'));
    const version = this.selectionVersion;
    const result = await this.execute(() => this.repository.deleteProject(project.id));
    if (version === this.selectionVersion && result.ok) {
      this.projectsState.update((items) => items.filter((item) => item.id !== project.id));
      if (this.project()?.id === project.id) this.projectState.set(null);
    }
    return result;
  }

  selectProject(project: ProjectSummary): void {
    if (project.workspaceId !== this.workspace()?.id) {
      this.errorState.set(domainError('VALIDATION_FAILED', 'Project belongs to a different workspace.'));
      return;
    }
    this.projectState.set(project);
  }

  chooseProject(): void {
    this.projectState.set(null);
  }

  closeWorkspace(): void {
    this.selectionVersion++;
    this.setupOrigin.set(null);
    this.workspaceState.set(null);
    this.projectState.set(null);
    this.projectsState.set([]);
    this.errorState.set(null);
  }

  private async selectWorkspace(action: () => Promise<Result<Workspace>>): Promise<Result<Workspace>> {
    const version = ++this.selectionVersion;
    const result = await this.execute(action);
    if (version !== this.selectionVersion) return result;
    if (result.ok) {
      this.workspaceState.set(result.value);
      this.projectState.set(null);
      this.projectsState.set([]);
      await this.loadProjects();
    }
    return result;
  }

  private async execute<T>(action: () => Promise<Result<T>>): Promise<Result<T>> {
    this.pendingState.update((n) => n + 1);
    this.errorState.set(null);
    try {
      const result = await action();
      if (!result.ok) this.errorState.set(result.error);
      return result;
    } catch (cause) {
      const error = domainError(
        'TRANSPORT_FAILED',
        cause instanceof Error ? cause.message : 'Request failed.',
        { cause },
      );
      this.errorState.set(error);
      return err(error);
    } finally {
      this.pendingState.update((n) => n - 1);
    }
  }
}
