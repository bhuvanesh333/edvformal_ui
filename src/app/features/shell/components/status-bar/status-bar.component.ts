import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { NzBadgeModule } from 'ng-zorro-antd/badge';
import { RunStateService } from '@features/run-log/run-state.service';
@Component({
  selector: 'app-status-bar',
  standalone: true,
  imports: [NzBadgeModule],
  templateUrl: './status-bar.component.html',
  styleUrl: './status-bar.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class StatusBarComponent {
  readonly run = inject(RunStateService);
  readonly startedAt = computed(() => {
    const value = this.run.status()?.startedAt;
    return value ? new Date(value).toLocaleTimeString() : null;
  });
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
