import { CexPanelComponent } from '@features/waveform/cex-panel/cex-panel.component';
import { TracePanelStateService } from '@features/waveform/trace-panel-state.service';
import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  effect,
  HostListener,
  inject,
  signal,
  untracked,
} from '@angular/core';
import { Router, RouterOutlet } from '@angular/router';
import { NUMERIC_ACCELERATOR_SCREENS, screenPath } from '@config/screens';
import { AssistantPanelComponent } from '@features/assistant/assistant-panel/assistant-panel.component';
import { EditorStateService } from '@features/editor/editor-state.service';
import { LanguageServerService } from '@features/editor/language-server.service';
import { ProjectFilesStateService } from '@features/project-files/project-files-state.service';
import { RunLogPanelComponent } from '@features/run-log/run-log-panel/run-log-panel.component';
import { RunStateService } from '@features/run-log/run-state.service';
import { ProjectPickerComponent } from '@features/workspace/project-picker/project-picker.component';
import { WorkspaceLauncherComponent } from '@features/workspace/workspace-launcher/workspace-launcher.component';
import { WorkspaceStateService } from '@features/workspace/workspace-state.service';
import { CommandRunnerService } from '../commands/command-runner.service';
import { NavRailComponent } from '../components/nav-rail/nav-rail.component';
import { ShellModalsComponent } from '../components/shell-modals/shell-modals.component';
import { StatusBarComponent } from '../components/status-bar/status-bar.component';
import { TitleBarComponent } from '../components/title-bar/title-bar.component';
import { ToolbarComponent } from '../components/toolbar/toolbar.component';
import { ShellStateService } from '../shell-state.service';
import { isTextEntryTarget } from '@shared/utils/keyboardShortcuts';
import { ScreenErrorService } from '../screen-error.service';
import { NzResultModule } from 'ng-zorro-antd/result';
import { NzButtonModule } from 'ng-zorro-antd/button';

@Component({
  selector: 'app-app-shell',
  standalone: true,
  imports: [
    AssistantPanelComponent,
    CexPanelComponent,
    ShellModalsComponent,
    RouterOutlet,
    NzResultModule,
    NzButtonModule,
    WorkspaceLauncherComponent,
    ProjectPickerComponent,
    TitleBarComponent,
    ToolbarComponent,
    NavRailComponent,
    StatusBarComponent,
    RunLogPanelComponent,
  ],
  templateUrl: './app-shell.component.html',
  styleUrl: './app-shell.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AppShellComponent {
  readonly screenError = inject(ScreenErrorService);
  reloadApplication(): void {
    window.location.reload();
  }
  readonly workspace = inject(WorkspaceStateService);
  readonly shell = inject(ShellStateService);
  readonly editor = inject(EditorStateService);
  readonly run = inject(RunStateService);
  readonly trace = inject(TracePanelStateService);
  private readonly language = inject(LanguageServerService);
  private readonly files = inject(ProjectFilesStateService);
  private readonly router = inject(Router);
  private readonly commands = inject(CommandRunnerService);
  readonly isAdmin = signal(false);
  constructor() {
    const navigation = this.router.events.subscribe(() => {
      this.isAdmin.set(this.router.url.split('?')[0] === '/admin');
      this.screenError.reset();
    });
    inject(DestroyRef).onDestroy(() => navigation.unsubscribe());
    this.isAdmin.set(this.router.url.split('?')[0] === '/admin');
    effect(() => {
      const project = this.workspace.project();
      untracked(() => {
        if (this.trace.target() && this.trace.target()?.projectId !== project?.id) this.trace.close();
        if (project) {
          this.language.disconnect();
          this.shell.restoreProjectMode();
          void this.files.connect(project.id);
          void this.run.connect(project.id);
        } else {
          this.files.disconnect();
          this.run.disconnect();
          this.language.disconnect();
        }
      });
    });
    effect(() => {
      if (this.run.status()?.state === 'running') this.shell.logVisible.set(true);
    });
  }
  @HostListener('window:message', ['$event']) async message(event: MessageEvent) {
    if (event.origin !== window.location.origin || event.data?.type !== 'edvformal:go-to-rtl-source') return;
    const project = this.workspace.project();
    const data = event.data;
    if (
      !project ||
      typeof data.path !== 'string' ||
      typeof data.line !== 'number' ||
      (data.projectId && data.projectId !== project.id)
    )
      return;
    const result = await this.editor.open(project.id, data.path);
    if (result.ok) {
      this.editor.reveal.set({
        projectId: project.id,
        path: data.path,
        line: data.line,
        column: typeof data.column === 'number' ? data.column : 1,
      });
      await this.router.navigateByUrl('/files');
      this.trace.minimize();
      window.focus();
    }
  }
  @HostListener('window:beforeunload', ['$event']) beforeUnload(event: BeforeUnloadEvent) {
    if (this.editor.dirtyDocuments().length) {
      event.preventDefault();
      event.returnValue = '';
    }
  }
  @HostListener('window:keydown', ['$event']) keydown(event: KeyboardEvent) {
    if (event.defaultPrevented) return;
    if (event.key === 'Escape') {
      if (this.shell.openModal()) this.shell.openModal.set(null);
      else if (this.shell.commandsVisible()) this.shell.commandsVisible.set(false);
      return;
    }
    if (!(event.ctrlKey || event.metaKey) || event.altKey) return;
    const key = event.key.toLowerCase();
    const run = (id: string) => {
      event.preventDefault();
      this.commands.run(id);
    };
    if ((key === 'k' || key === 'p') && !event.shiftKey) {
      event.preventDefault();
      this.shell.commandsVisible.update((open) => !open);
      return;
    }
    if (isTextEntryTarget(event.target)) return;
    const screen = NUMERIC_ACCELERATOR_SCREENS[Number(event.key) - 1];
    if (screen && !event.shiftKey) {
      event.preventDefault();
      void this.router.navigateByUrl(screenPath(screen));
      return;
    }
    if (key === 's' && !event.shiftKey) {
      const active = this.editor.active();
      if (active) {
        event.preventDefault();
        void this.editor.save(active.projectId, active.path);
      }
    } else if (key === 'n' && !event.shiftKey) run('file.new-project');
    else if (key === 'o') run(event.shiftKey ? 'file.open-workspace' : 'file.open-project');
    else if (key === ',' && !event.shiftKey) run('nav.settings');
    else if (key === '?' || (key === '/' && event.shiftKey)) run('help.shortcuts');
    else if (key === 'r' && !event.shiftKey) run('run.prove-all');
    else if (key === 'f' && event.shiftKey) run('edit.find-in-files');
  }
}
