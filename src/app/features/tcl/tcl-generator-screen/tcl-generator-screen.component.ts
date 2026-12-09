import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  inject,
  signal,
  untracked,
} from '@angular/core';
import { FormsModule } from '@angular/forms';
import { NzAlertModule } from 'ng-zorro-antd/alert';
import { NzBadgeModule } from 'ng-zorro-antd/badge';
import { NzButtonModule } from 'ng-zorro-antd/button';
import { NzCollapseModule } from 'ng-zorro-antd/collapse';
import { NzMessageService } from 'ng-zorro-antd/message';
import { NzIconModule } from 'ng-zorro-antd/icon';
import { NzInputModule } from 'ng-zorro-antd/input';
import { NzTagModule } from 'ng-zorro-antd/tag';
import { CodeEditorComponent } from '@features/editor/code-editor/code-editor.component';
import type { EditorDocument } from '@features/editor/editor-state.service';
import { PreferencesStateService } from '@features/settings/preferences-state.service';
import { ShellStateService } from '@features/shell/shell-state.service';
import { PanelComponent } from '@shared/components/panel/panel.component';
import { ScreenContainerComponent } from '@shared/components/screen-container/screen-container.component';
import { WorkspaceStateService } from '@features/workspace/workspace-state.service';
import { TclElaborationFormComponent } from '../tcl-elaboration-form/tcl-elaboration-form.component';
import { TclFcvFormComponent } from '../tcl-fcv-form/tcl-fcv-form.component';
import { TclFpvFormComponent } from '../tcl-fpv-form/tcl-fpv-form.component';
import { TclSchedulingFormComponent } from '../tcl-scheduling-form/tcl-scheduling-form.component';
import { TclSetupFormComponent } from '../tcl-setup-form/tcl-setup-form.component';
import { TclSourcesFormComponent } from '../tcl-sources-form/tcl-sources-form.component';
import { TclStateService } from '../tcl-state.service';
import { TclTasksFormComponent } from '../tcl-tasks-form/tcl-tasks-form.component';
import { TclValidationListComponent } from '../tcl-validation-list/tcl-validation-list.component';
@Component({
  selector: 'app-tcl-generator-screen',
  standalone: true,
  imports: [
    FormsModule,
    NzAlertModule,
    NzBadgeModule,
    NzButtonModule,
    NzCollapseModule,
    NzIconModule,
    NzInputModule,
    NzTagModule,
    CodeEditorComponent,
    PanelComponent,
    ScreenContainerComponent,
    TclSetupFormComponent,
    TclElaborationFormComponent,
    TclFpvFormComponent,
    TclFcvFormComponent,
    TclSchedulingFormComponent,
    TclSourcesFormComponent,
    TclTasksFormComponent,
    TclValidationListComponent,
  ],
  templateUrl: './tcl-generator-screen.component.html',
  styleUrl: './tcl-generator-screen.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class TclGeneratorScreenComponent {
  readonly state = inject(TclStateService);
  readonly workspace = inject(WorkspaceStateService);
  readonly preferences = inject(PreferencesStateService);
  readonly shell = inject(ShellStateService);
  private readonly message = inject(NzMessageService);
  readonly cursor = signal({ line: 1, column: 1 });
  readonly previewDocument = computed<EditorDocument>(() => ({
    instanceId: 0,
    projectId: 'tcl-preview',
    path: this.state.config().filename,
    content: this.state.text(),
    savedContent: this.state.text(),
    revision: 0,
  }));
  readonly collapsed = signal<readonly string[]>(['tasks', 'scheduling']);
  readonly groups = () => {
    const mode = this.state.config().appMode;
    return [
      { key: 'setup', tag: 'setup', title: 'workdir · project · appmode', required: true },
      { key: 'sources', tag: 'sources', title: 'analyze · add_files · defines', required: true },
      { key: 'elaborate', tag: 'elaborate', title: 'top · parameters · clock · reset', required: true },
      {
        key: 'mode',
        tag: mode.toLowerCase(),
        title: mode === 'FPV' ? 'FPV settings' : 'FCV settings',
        required: true,
      },
      { key: 'tasks', tag: 'tasks', title: 'create_task · current_task', required: false },
      { key: 'scheduling', tag: 'scheduling', title: 'jobs · timeout · cache · execution', required: false },
    ];
  };
  toggle(key: string, open: boolean) {
    this.collapsed.update((list) => (open ? list.filter((k) => k !== key) : [...new Set([...list, key])]));
  }
  async copy() {
    try {
      await navigator.clipboard.writeText(this.state.text());
      this.message.success('Copied .tcl to clipboard');
    } catch {
      this.message.error('Clipboard unavailable — use Download instead');
    }
  }
  constructor() {
    effect(() => {
      const project = this.workspace.project();
      const appMode = this.shell.app() === 'FCV' ? 'FCV' : 'FPV';
      if (project)
        untracked(() => void this.state.connect(project.id, project.name, project.topModule ?? '', appMode));
      else untracked(() => this.state.disconnect());
    });
  }
  download() {
    const url = URL.createObjectURL(new Blob([this.state.text()], { type: 'text/plain' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = this.state.config().filename.split('/').pop() ?? 'run.tcl';
    link.click();
    URL.revokeObjectURL(url);
    this.message.success(`Downloaded ${link.download}`);
  }
}
