import { ChangeDetectionStrategy, Component, computed, inject, output, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router } from '@angular/router';
import { WorkspaceStateService } from '@features/workspace/workspace-state.service';
import { ShellStateService } from '@features/shell/shell-state.service';
import { formatBytes } from '@shared/utils/format';
import {
  KeyValueListComponent,
  type KeyValueEntry,
} from '@shared/components/key-value-list/key-value-list.component';
import { PanelComponent } from '@shared/components/panel/panel.component';
import { ReadoutHeaderComponent } from '@shared/components/readout-header/readout-header.component';
import { ScreenContainerComponent } from '@shared/components/screen-container/screen-container.component';
import { NzAutocompleteModule } from 'ng-zorro-antd/auto-complete';
import { NzButtonModule } from 'ng-zorro-antd/button';
import { NzCardModule } from 'ng-zorro-antd/card';
import { NzFormModule } from 'ng-zorro-antd/form';
import { NzIconModule } from 'ng-zorro-antd/icon';
import { NzInputModule } from 'ng-zorro-antd/input';
import { NzListModule } from 'ng-zorro-antd/list';
import { NzProgressModule } from 'ng-zorro-antd/progress';
import { NzStepsModule } from 'ng-zorro-antd/steps';
import { NzUploadModule } from 'ng-zorro-antd/upload';
import { NewProjectStateService } from '../new-project-state.service';
@Component({
  selector: 'app-new-project-screen',
  standalone: true,
  imports: [
    FormsModule,
    KeyValueListComponent,
    NzAutocompleteModule,
    NzButtonModule,
    NzCardModule,
    NzFormModule,
    NzIconModule,
    NzInputModule,
    NzListModule,
    NzProgressModule,
    NzStepsModule,
    NzUploadModule,
    PanelComponent,
    ReadoutHeaderComponent,
    ScreenContainerComponent,
  ],
  templateUrl: './new-project-screen.component.html',
  styleUrl: './new-project-screen.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class NewProjectScreenComponent {
  readonly state = inject(NewProjectStateService);
  readonly workspace = inject(WorkspaceStateService);
  private readonly shell = inject(ShellStateService);
  private readonly router = inject(Router);
  readonly created = output<void>();
  readonly cancelled = output<void>();
  readonly steps = ['Project', 'Sources', 'Top Module', 'Review'];
  readonly formatBytes = formatBytes;
  readonly nameTouched = signal(false);
  readonly nameError = computed(() =>
    this.nameTouched() && !this.state.validation().valid ? (this.state.validation().error ?? '') : '',
  );
  readonly metrics = computed(() => [
    { key: 'step', label: `of ${this.steps.length}`, value: this.state.step() + 1, tone: 'info' as const },
    { key: 'sources', label: 'sources', value: this.state.files().length, tone: 'neutral' as const },
  ]);
  readonly filteredCandidates = computed(() => {
    const query = this.state.topModule().toLowerCase();
    return this.state.candidates().filter((c) => `${c.name} ${c.path}`.toLowerCase().includes(query));
  });
  readonly reviewEntries = computed<readonly KeyValueEntry[]>(() => [
    { key: 'name', label: 'Name', value: this.state.name() },
    { key: 'location', label: 'Location', value: this.state.projectPath() },
    this.state.topModule()
      ? { key: 'top', label: 'Top module', value: this.state.topModule() }
      : { key: 'top', label: 'Top module', value: '(not set)', tone: 'warning' },
    { key: 'files', label: 'Source files', value: `${this.state.files().length} entries` },
  ]);
  readonly scanPercent = computed(() => {
    const progress = this.state.scanProgress();
    return progress && progress.total ? Math.round((progress.done / progress.total) * 100) : 0;
  });
  readonly scanFormat = () => {
    const progress = this.state.scanProgress();
    return progress ? `Scanning ${progress.done}/${progress.total}` : '';
  };
  readonly beforeUpload = (file: import('ng-zorro-antd/upload').NzUploadFile): boolean => {
    this.state.addFiles([file as unknown as File]);
    return false;
  };
  next(): void {
    if (this.state.step() === 0) {
      this.nameTouched.set(true);
      if (!this.state.validation().valid) return;
    }
    this.state.next();
  }
  selectFiles(event: Event): void {
    const input = event.target as HTMLInputElement;
    this.state.addFiles(Array.from(input.files ?? []));
    input.value = '';
  }
  drop(event: DragEvent): void {
    event.preventDefault();
    this.state.addFiles(Array.from(event.dataTransfer?.files ?? []));
  }
  async create(): Promise<void> {
    const project = await this.state.create();
    if (project) await this.open(project);
  }
  async continueWithoutUpload(): Promise<void> {
    const project = this.state.pendingProject();
    if (project && !this.state.busy()) await this.open(project, false);
  }
  private async open(project: import('@core/domain/models').ProjectSummary, uploaded = true): Promise<void> {
    const path = uploaded ? this.state.topModulePath() : null;
    this.shell.newProjectSource.set({ projectId: project.id, path: path ? 'design/' + path : null });
    this.workspace.selectProject(project);
    this.workspace.setupOrigin.set(null);
    this.state.reset();
    this.created.emit();
    await this.router.navigateByUrl('/files');
  }
  cancel(): void {
    this.state.reset();
    this.cancelled.emit();
    if (this.workspace.project()) void this.router.navigateByUrl('/files');
  }
}
