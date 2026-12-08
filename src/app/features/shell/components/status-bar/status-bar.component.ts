import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { NzBadgeModule } from 'ng-zorro-antd/badge';
import { RunStateService } from '@features/run-log/run-state.service';
import { ShellStateService } from '../../shell-state.service';
import { env } from '@config/env';
import { EditorStateService } from '@features/editor/editor-state.service';
import { WorkspaceStateService } from '@features/workspace/workspace-state.service';
@Component({
  selector: 'app-status-bar',
  standalone: true,
  imports: [NzBadgeModule],
  templateUrl: './status-bar.component.html',
  styleUrl: './status-bar.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class StatusBarComponent {
  readonly state = inject(WorkspaceStateService);
  readonly editor = inject(EditorStateService);
  readonly source = env.dataSource;
  readonly run = inject(RunStateService);
  readonly shell = inject(ShellStateService);
  private readonly presentation = {
    idle: { badge: 'default', label: 'NOT RUNNING' },
    running: { badge: 'processing', label: 'RUNNING' },
    completed: { badge: 'success', label: 'COMPLETED' },
    failed: { badge: 'error', label: 'FAILED' },
    stopped: { badge: 'warning', label: 'STOPPED' },
  } as const;
  private readonly current = computed(() => {
    const state = this.run.status()?.state;
    return this.presentation[(state as keyof typeof this.presentation) ?? 'idle'] ?? this.presentation.idle;
  });
  readonly badge = computed(() => this.current().badge);
  readonly label = computed(() => this.current().label);
}
