import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { FormControl, FormGroup, FormsModule, ReactiveFormsModule, Validators } from '@angular/forms';
import { ThemeStateService } from '@features/settings/theme-state.service';
import { formatRelativeTime } from '@shared/utils/format';
import { validateResourceName } from '@core/domain/models';
import { WorkspaceStateService } from '@features/workspace/workspace-state.service';
import { APP_CONFIG } from '@config/app.config';
import { BrandMarkComponent } from '@shared/components/brand-mark/brand-mark.component';
import { NzButtonModule } from 'ng-zorro-antd/button';
import { NzCardModule } from 'ng-zorro-antd/card';
import { NzFormModule } from 'ng-zorro-antd/form';
import { NzIconModule } from 'ng-zorro-antd/icon';
import { NzInputModule } from 'ng-zorro-antd/input';
import { NzSkeletonModule } from 'ng-zorro-antd/skeleton';
import { NzTagModule } from 'ng-zorro-antd/tag';

@Component({
  selector: 'app-workspace-launcher',
  standalone: true,
  imports: [
    FormsModule,
    ReactiveFormsModule,
    BrandMarkComponent,
    NzButtonModule,
    NzCardModule,
    NzFormModule,
    NzIconModule,
    NzInputModule,
    NzSkeletonModule,
    NzTagModule,
  ],
  templateUrl: './workspace-launcher.component.html',
  styleUrl: './workspace-launcher.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class WorkspaceLauncherComponent {
  readonly theme = inject(ThemeStateService);
  readonly state = inject(WorkspaceStateService);
  readonly appName = APP_CONFIG.name;
  readonly search = signal('');
  readonly nameTouched = signal(false);
  readonly createForm = new FormGroup({
    name: new FormControl('', {
      nonNullable: true,
      validators: [Validators.required, Validators.pattern(/.*\S.*/)],
    }),
  });
  /** The name as a signal, so the error and "Saved as" hint follow every keystroke. */
  private readonly nameValue = toSignal(this.createForm.controls.name.valueChanges, {
    initialValue: this.createForm.controls.name.value,
  });
  readonly nameValidationState = computed(() => validateResourceName(this.nameValue()));
  readonly nameError = computed(() => {
    const validation = this.nameValidationState();
    return this.nameTouched() && !validation.valid ? (validation.error ?? '') : '';
  });
  readonly openingPath = signal<string | null>(null);
  readonly relativeTime = formatRelativeTime;
  readonly filteredRecent = computed(() => {
    const query = this.search().trim();
    if (!query) return this.state.recent();
    let pattern: RegExp | null = null;
    try {
      pattern = new RegExp(query, 'i');
    } catch {
      /* Treat incomplete expressions as plain text. */
    }
    return this.state
      .recent()
      .filter((workspace) =>
        pattern
          ? pattern.test(workspace.name) || pattern.test(workspace.path)
          : `${workspace.name} ${workspace.path}`.toLowerCase().includes(query.toLowerCase()),
      );
  });
  async openRecent(path: string): Promise<void> {
    if (this.state.loading()) return;
    this.openingPath.set(path);
    try {
      await this.state.openByPath(path);
    } finally {
      this.openingPath.set(null);
    }
  }
  readonly pathForm = new FormGroup({
    path: new FormControl('', {
      nonNullable: true,
      validators: Validators.required,
    }),
  });
  constructor() {
    void this.state.loadRecent();
  }
  get nameValidation() {
    return this.nameValidationState();
  }
  async create() {
    this.nameTouched.set(true);
    if (this.createForm.invalid || !this.nameValidation.valid) return;
    const result = await this.state.createWorkspace({
      name: this.nameValidation.directoryName,
    });
    // A new workspace is empty, so go straight to the project wizard (React:
    // `projectSetupStarted('launcher')`).
    if (result.ok) this.state.setupOrigin.set('launcher');
  }
  async open() {
    if (this.pathForm.invalid) return;
    await this.state.openByPath(this.pathForm.getRawValue().path.trim());
  }
}
