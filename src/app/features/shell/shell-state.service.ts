import { Injectable, computed, inject, signal } from '@angular/core';
import { Router } from '@angular/router';
import { injectService, TOKENS } from '@core/di/providers';
import { EditorStateService } from '@features/editor/editor-state.service';
import { VerificationApp } from '@core/domain/enums';
import { WorkspaceStateService } from '@features/workspace/workspace-state.service';
import type { ModalId } from './commands/commands';
import { loadProjectAppMode, saveProjectAppMode } from '@infra/storage/projectAppMode';

@Injectable({ providedIn: 'root' })
export class ShellStateService {
  private readonly workspace = inject(WorkspaceStateService);
  private readonly router = inject(Router);
  private readonly appState = signal<VerificationApp>(VerificationApp.FPV);
  readonly app = this.appState.asReadonly();
  private readonly files = injectService(TOKENS.WorkspaceFiles);
  private readonly editor = inject(EditorStateService);
  readonly openingExistingProject = signal<string | null>(null);
  readonly newProjectSource = signal<{ projectId: string; path: string | null } | null>(null);
  readonly logVisible = signal(false);
  readonly openModal = signal<ModalId | null>(null);
  readonly railVisible = signal(true);
  readonly statusBarVisible = signal(true);
  readonly appTabsVisible = signal(true);
  readonly globalSearchQuery = signal('');
  readonly commandsVisible = signal(false);
  readonly showModeChoice = signal(false);
  readonly assistantVisible = signal(false);
  readonly assistantMode = signal<'docked' | 'minimized' | 'fullscreen'>('docked');
  readonly projectId = computed(() => this.workspace.project()?.id ?? null);
  restoreProjectMode(): void {
    const project = this.workspace.project();
    const restored = project ? loadProjectAppMode(project.path) : null;
    this.appState.set(restored ?? VerificationApp.FPV);
    this.showModeChoice.set(Boolean(project && !restored && this.openingExistingProject() !== project.id));
  }
  restoreExistingMode(projectId: string, path: string, text: string | null): void {
    if (this.workspace.project()?.id !== projectId || this.openingExistingProject() !== projectId) return;
    const match = /^set_appmode\s+(FPV|FCV)\s*$/m.exec(text ?? '');
    const fromFile =
      match?.[1] === 'FCV' ? VerificationApp.FCV : match?.[1] === 'FPV' ? VerificationApp.FPV : null;
    this.appState.set(loadProjectAppMode(path) ?? fromFile ?? VerificationApp.FPV);
    this.showModeChoice.set(false);
    this.openingExistingProject.set(null);
  }
  selectApp(app: VerificationApp): void {
    this.appState.set(app);
    this.showModeChoice.set(false);
    const project = this.workspace.project();
    if (project) saveProjectAppMode(project.path, app);
    const source = this.newProjectSource();
    this.newProjectSource.set(null);
    if (source && project?.id === source.projectId) {
      void this.router.navigateByUrl('/files');
      void this.openNewProject(source, app);
    } else void this.router.navigateByUrl(app === VerificationApp.FCV ? '/fcv' : '/properties');
  }
  private async openNewProject(
    source: { projectId: string; path: string | null },
    app: VerificationApp,
  ): Promise<void> {
    try {
      const current = await this.files.readFile(source.projectId, 'run/run.tcl');
      if (this.workspace.project()?.id !== source.projectId) return;
      if (current.ok) {
        const updated = current.value.replace(
          /^set_appmode\s+\S+$/m,
          `set_appmode ${app === VerificationApp.FCV ? 'FCV' : 'FPV'}`,
        );
        if (updated !== current.value) await this.files.writeFile(source.projectId, 'run/run.tcl', updated);
      }
      if (this.workspace.project()?.id !== source.projectId) return;
      if (current.ok) await this.editor.open(source.projectId, 'run/run.tcl');
      if (source.path && this.workspace.project()?.id === source.projectId)
        await this.editor.open(source.projectId, source.path);
    } catch {
      /* Mode choice remains available when a scaffold file is missing. */
    }
  }
}
