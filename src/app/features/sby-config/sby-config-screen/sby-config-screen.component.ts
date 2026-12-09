import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router } from '@angular/router';
import { NzAlertModule } from 'ng-zorro-antd/alert';
import { NzBadgeModule } from 'ng-zorro-antd/badge';
import { NzButtonModule } from 'ng-zorro-antd/button';
import { NzCollapseModule } from 'ng-zorro-antd/collapse';
import { NzIconModule } from 'ng-zorro-antd/icon';
import { NzInputModule } from 'ng-zorro-antd/input';
import { NzMessageService } from 'ng-zorro-antd/message';
import { NzTagModule } from 'ng-zorro-antd/tag';
import { CodeEditorComponent } from '@features/editor/code-editor/code-editor.component';
import type { EditorDocument } from '@features/editor/editor-state.service';
import { PreferencesStateService } from '@features/settings/preferences-state.service';
import { PanelComponent } from '@shared/components/panel/panel.component';
import { ScreenContainerComponent } from '@shared/components/screen-container/screen-container.component';
import { SbyStateService } from '../sby-state.service';
import { SbyOptionsFormComponent } from '../sby-options-form/sby-options-form.component';
import { SbyEnginesFormComponent } from '../sby-engines-form/sby-engines-form.component';
import { SbyScriptFormComponent } from '../sby-script-form/sby-script-form.component';
import { SbyFilesFormComponent } from '../sby-files-form/sby-files-form.component';
import { SbyOverridesFormComponent } from '../sby-overrides-form/sby-overrides-form.component';
import { SbyValidationListComponent } from '../sby-validation-list/sby-validation-list.component';

@Component({
  selector: 'app-sby-config-screen',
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
    SbyOptionsFormComponent,
    SbyEnginesFormComponent,
    SbyScriptFormComponent,
    SbyFilesFormComponent,
    SbyOverridesFormComponent,
    SbyValidationListComponent,
  ],
  templateUrl: './sby-config-screen.component.html',
  styleUrl: './sby-config-screen.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SbyConfigScreenComponent {
  readonly state = inject(SbyStateService);
  readonly preferences = inject(PreferencesStateService);
  private readonly router = inject(Router);
  private readonly message = inject(NzMessageService);
  readonly cursor = signal({ line: 1, column: 1 });
  readonly previewDocument = computed<EditorDocument>(() => ({
    instanceId: 0,
    projectId: 'sby-preview',
    path: this.state.config().filename,
    content: this.state.text(),
    savedContent: this.state.text(),
    revision: 0,
  }));
  readonly groups = [
    { key: 'options', required: 'required' },
    { key: 'engines', required: 'required · at least one' },
    { key: 'script', required: 'required' },
    { key: 'files', required: 'required' },
    { key: 'overrides', required: '' },
  ];
  async generate(run = false): Promise<void> {
    if (!(await this.state.save(run))) return;
    this.message.success(this.state.status());
    if (run) await this.router.navigateByUrl('/properties');
  }
  async copy(): Promise<void> {
    try {
      await navigator.clipboard.writeText(this.state.text());
      this.message.success('Copied .sby to clipboard');
    } catch {
      this.message.error('Clipboard unavailable — use Download instead');
    }
  }
  download(): void {
    const url = URL.createObjectURL(new Blob([this.state.text()], { type: 'text/plain;charset=utf-8' }));
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = this.state.config().filename.replace(/.*\//, '');
    anchor.click();
    URL.revokeObjectURL(url);
    this.message.success(`Downloaded ${anchor.download}`);
  }
}
