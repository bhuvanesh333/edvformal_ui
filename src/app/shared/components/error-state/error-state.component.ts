import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';
import { NzButtonModule } from 'ng-zorro-antd/button';
import { NzIconModule } from 'ng-zorro-antd/icon';
import { NzResultModule } from 'ng-zorro-antd/result';
import type { DomainError } from '@core/result/Result';

const TITLE_BY_CODE: Readonly<Record<string, string>> = {
  NOT_FOUND: 'Not found',
  VALIDATION_FAILED: 'Invalid request',
  PARSE_FAILED: 'Could not parse',
  CONFLICT: 'Conflicting state',
  TRANSPORT_FAILED: 'Cannot reach edvformal_server',
  UNSUPPORTED: 'Not supported',
  UNKNOWN: 'Something went wrong',
};

/** Renders a failed operation's `DomainError` with its own message and an optional retry. */
@Component({
  selector: 'app-error-state',
  imports: [NzButtonModule, NzIconModule, NzResultModule],
  templateUrl: './error-state.component.html',
  styleUrl: './error-state.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ErrorStateComponent {
  readonly error = input<DomainError | undefined>();
  readonly context = input<string>();
  readonly retryRequested = output<void>();
  readonly heading = computed(
    () => TITLE_BY_CODE[this.error()?.code ?? 'UNKNOWN'] ?? TITLE_BY_CODE['UNKNOWN'],
  );
  readonly subtitle = computed(() => [this.context(), this.error()?.message].filter(Boolean).join(' — '));
  readonly retryable = input(true);
  readonly retry = computed(() => (this.retryable() ? () => this.retryRequested.emit() : null));
}
