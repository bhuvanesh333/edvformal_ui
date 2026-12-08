import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { Router } from '@angular/router';
import { injectService, TOKENS } from '@core/di/providers';
import { ShellStateService } from '@features/shell/shell-state.service';
import { EditorStateService } from '@features/editor/editor-state.service';
import { findTopModulePath } from '../open-project-files';
import type { ProjectSummary } from '@core/domain/models';
import { NewProjectScreenComponent } from '@features/new-project/new-project-screen/new-project-screen.component';
import { BrandMarkComponent } from '@shared/components/brand-mark/brand-mark.component';
import { NzButtonModule } from 'ng-zorro-antd/button';
import { NzEmptyModule } from 'ng-zorro-antd/empty';
import { NzIconModule } from 'ng-zorro-antd/icon';
import { NzModalModule, NzModalService } from 'ng-zorro-antd/modal';
import { ProjectListComponent } from '@features/open-project/project-list/project-list.component';
import { WorkspaceStateService } from '@features/workspace/workspace-state.service';
@Component({
  selector: 'app-project-picker',
  standalone: true,
  imports: [
    BrandMarkComponent,
    NzButtonModule,
    NzEmptyModule,
    NzIconModule,
    NzModalModule,
    ProjectListComponent,
    NewProjectScreenComponent,
  ],
  templateUrl: './project-picker.component.html',
  styleUrl: './project-picker.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ProjectPickerComponent {
  readonly state = inject(WorkspaceStateService);
  private readonly shell = inject(ShellStateService);
  private readonly files = injectService(TOKENS.WorkspaceFiles);
  private readonly editor = inject(EditorStateService);
  private readonly modal = inject(NzModalService);
  readonly openingId = signal<string | null>(null);
  readonly deletingId = signal<string | null>(null);
  private readonly router = inject(Router);
  /** The picker's "New project" / "Create a project" — React's `createProjectHere`. */
  startSetup(): void {
    this.state.setupOrigin.set('picker');
  }
  /**
   * Back to wherever the wizard was opened from: this picker, or the
   * launcher when it was a just-created workspace (React's
   * `projectSetupCancelled`).
   */
  cancelSetup(): void {
    if (this.state.setupOrigin() === 'launcher') this.state.closeWorkspace();
    else this.state.setupOrigin.set(null);
  }
  confirmDelete(project: ProjectSummary): void {
    this.modal.confirm({
      nzTitle: `Delete '${project.name}'?`,
      nzContent: 'The project will be archived; its files remain on disk.',
      nzOkText: 'Delete',
      nzOkDanger: true,
      nzOnOk: async () => {
        this.deletingId.set(project.id);
        await this.state.deleteProject(project);
        this.deletingId.set(null);
      },
    });
  }
  async select(project: ProjectSummary) {
    if (this.openingId()) return;
    this.openingId.set(project.id);
    try {
      await this.open(project);
    } finally {
      this.openingId.set(null);
    }
  }
  private async open(project: ProjectSummary) {
    this.shell.openingExistingProject.set(project.id);
    this.state.selectProject(project);
    await this.router.navigateByUrl('/files');
    const [top, run] = await Promise.all([
      findTopModulePath(this.files, project.id, project.topModule ?? ''),
      this.files.readFile(project.id, 'run/run.tcl').catch(() => null),
    ]);
    if (this.state.project()?.id !== project.id) return;
    this.shell.restoreExistingMode(project.id, project.path, run?.ok ? run.value : null);
    if (run?.ok) await this.editor.open(project.id, 'run/run.tcl');
    if (top && this.state.project()?.id === project.id) await this.editor.open(project.id, top);
  }
}
