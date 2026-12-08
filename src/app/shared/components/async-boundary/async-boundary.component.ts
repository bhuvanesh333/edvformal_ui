import { ChangeDetectionStrategy, Component, computed, effect, input, output } from '@angular/core';
import { NzSkeletonModule } from 'ng-zorro-antd/skeleton';
import type { DomainError } from '@core/result/Result';
import { ErrorStateComponent } from '../error-state/error-state.component';

/** How long a `TRANSPORT_FAILED` error is treated as still-loading before it is shown. */
const TRANSPORT_RETRY_DELAY_MS = 1500;

/**
 * Uniform loading/error/success handling: skeleton while loading, an error
 * state with retry on failure, and the projected content otherwise. A
 * transport failure is quietly retried first, since it is often transient.
 */
@Component({
  selector: 'app-async-boundary',
  imports: [NzSkeletonModule, ErrorStateComponent],
  templateUrl: './async-boundary.component.html',
  styleUrl: './async-boundary.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AsyncBoundaryComponent {
  readonly isLoading = input(false);
  readonly error = input<DomainError | undefined>();
  readonly context = input<string>();
  readonly skeletonRows = input(6);
  readonly retryable = input(true);
  readonly retry = output<void>();
  readonly transportRetrying = computed(() => this.error()?.code === 'TRANSPORT_FAILED' && this.retryable());
  constructor() {
    effect((onCleanup) => {
      if (!this.transportRetrying()) return;
      this.error();
      const timer = setTimeout(() => this.retry.emit(), TRANSPORT_RETRY_DELAY_MS);
      onCleanup(() => clearTimeout(timer));
    });
  }
}
