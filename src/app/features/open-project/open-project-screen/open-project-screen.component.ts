import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { Router } from '@angular/router';
import { injectService, TOKENS } from '@core/di/providers';
import { VerificationApp } from '@core/domain/enums';
import type { ProjectSummary } from '@core/domain/models';
import type { DomainError } from '@core/result/Result';
import { EditorStateService } from '@features/editor/editor-state.service';
import { ShellStateService } from '@features/shell/shell-state.service';
import { findTopModulePath } from '@features/workspace/open-project-files';
import { WorkspaceStateService } from '@features/workspace/workspace-state.service';
import { AsyncBoundaryComponent } from '@shared/components/async-boundary/async-boundary.component';
import { PanelComponent } from '@shared/components/panel/panel.component';
import { ScreenContainerComponent } from '@shared/components/screen-container/screen-container.component';
import { NzCardModule } from 'ng-zorro-antd/card';
import { NzEmptyModule } from 'ng-zorro-antd/empty';
import { NzMessageService } from 'ng-zorro-antd/message';
import { NzModalModule, NzModalService } from 'ng-zorro-antd/modal';
import { NzTagModule } from 'ng-zorro-antd/tag';

/** Tag colour per project status (React `STATUS_TAG_COLOR`). */
const STATUS_TAG_COLOR: Record<ProjectSummary['status'], string> = {
  draft: 'default',
  active: 'processing',
  archived: 'default',
};

/**
 * Open an existing project in the current workspace (React
 * `OpenProjectScreen`, the nav rail's SWITCH).
 *
 * Just a list — the workspace is already known, so there is nothing to browse
 * for. Switching away from a project that is already open asks first, since
 * the operator may have unsaved context riding on it.
 */
@Component({
  selector: 'app-open-project-screen',
  standalone: true,
  imports: [
    AsyncBoundaryComponent,
    NzCardModule,
    NzEmptyModule,
    NzModalModule,
    NzTagModule,
    PanelComponent,
    ScreenContainerComponent,
  ],
  templateUrl: './open-project-screen.component.html',
  styleUrl: './open-project-screen.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class OpenProjectScreenComponent {
  readonly workspace = inject(WorkspaceStateService);
  private readonly shell = inject(ShellStateService);
  private readonly editor = inject(EditorStateService);
  private readonly files = injectService(TOKENS.WorkspaceFiles);
  private readonly router = inject(Router);
  private readonly message = inject(NzMessageService);
  private readonly modal = inject(NzModalService);
  readonly statusColor = STATUS_TAG_COLOR;
  readonly loading = signal(true);
  readonly error = signal<DomainError | undefined>(undefined);

  constructor() {
    void this.load();
  }

  async load(): Promise<void> {
    this.loading.set(true);
    const result = await this.workspace.loadProjects();
    this.error.set(result.ok ? undefined : result.error);
    this.loading.set(false);
  }

  select(project: ProjectSummary): void {
    const active = this.workspace.project();
    // Re-selecting the open project, or opening one when none is open, needs
    // no confirmation — only switching away from a different open project does.
    if (active && active.id !== project.id) {
      this.modal.confirm({
        nzTitle: 'Switch project?',
        nzContent: `"${active.name}" is currently open. Switch to "${project.name}" instead?`,
        nzOkText: 'Switch',
        nzOnOk: () => this.enter(project),
      });
      return;
    }
    void this.enter(project);
  }

  /**
   * Opens the project with its default tabs (run.tcl and the top module's
   * source) and lands on its own app mode's screen: the mode saved for the
   * project, else run.tcl's `set_appmode`, else FPV.
   */
  private async enter(project: ProjectSummary): Promise<void> {
    this.shell.openingExistingProject.set(project.id);
    this.workspace.selectProject(project);
    const [top, run] = await Promise.all([
      findTopModulePath(this.files, project.id, project.topModule ?? ''),
      this.files.readFile(project.id, 'run/run.tcl').catch(() => null),
    ]);
    if (this.workspace.project()?.id !== project.id) return;
    this.shell.restoreExistingMode(project.id, project.path, run?.ok ? run.value : null);
    if (run?.ok) await this.editor.open(project.id, 'run/run.tcl');
    if (top && this.workspace.project()?.id === project.id) await this.editor.open(project.id, top);
    await this.router.navigateByUrl(this.shell.app() === VerificationApp.FCV ? '/fcv' : '/properties');
    this.message.success(`Project ${project.name} opened`);
  }
}
