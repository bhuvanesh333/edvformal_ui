import { ChangeDetectionStrategy, Component, effect, inject, untracked } from '@angular/core';
import { Router } from '@angular/router';
import { NzButtonModule } from 'ng-zorro-antd/button';
import { NzMessageService } from 'ng-zorro-antd/message';
import { injectService, TOKENS } from '@core/di/providers';
import { ScreenContainerComponent } from '@shared/components/screen-container/screen-container.component';
import { PanelComponent } from '@shared/components/panel/panel.component';
import { WorkspaceEditorPaneComponent } from '@features/project-files/workspace-editor-pane/workspace-editor-pane.component';
import { EditorStateService } from '../editor-state.service';
import { WorkspaceStateService } from '@features/workspace/workspace-state.service';
import { ShellStateService } from '@features/shell/shell-state.service';
@Component({
  selector: 'app-source-editor-screen',
  imports: [ScreenContainerComponent, PanelComponent, WorkspaceEditorPaneComponent, NzButtonModule],
  templateUrl: './source-editor-screen.component.html',
  styleUrl: './source-editor-screen.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SourceEditorScreenComponent {
  readonly editor = inject(EditorStateService);
  readonly shell = inject(ShellStateService);
  readonly workspace = inject(WorkspaceStateService);
  private readonly repo = injectService(TOKENS.ProjectRepository);
  private readonly message = inject(NzMessageService);
  private readonly router = inject(Router);
  constructor() {
    effect(() => {
      const project = this.workspace.project();
      untracked(() => {
        if (!project && !this.editor.active()) void this.openDefault();
      });
    });
  }
  private async openDefault() {
    const files = await this.repo.listSourceFiles();
    if (files.ok && !this.workspace.project() && !this.editor.active()) {
      const first = files.value.find((f) => f.isTop) ?? files.value[0];
      if (first) await this.editor.open('legacy', first.path);
    }
  }
  async elaborate() {
    this.message.info('Re-elaborating with ' + (this.editor.active()?.path ?? 'source') + '…');
    await this.router.navigateByUrl('/properties');
  }
}
