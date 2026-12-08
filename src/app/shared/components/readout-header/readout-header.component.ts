import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { NzStatisticModule } from 'ng-zorro-antd/statistic';

export interface ReadoutMetric {
  readonly key: string;
  readonly label: string;
  readonly value: string | number;
  /** Semantic emphasis. */
  readonly tone?: 'success' | 'error' | 'warning' | 'info' | 'neutral';
}

/**
 * Per-screen measurement-readout header: screen identity on the left, live
 * aggregate metrics on the right. Actions are projected via `[readoutActions]`.
 */
@Component({
  selector: 'app-readout-header',
  imports: [NzStatisticModule],
  templateUrl: './readout-header.component.html',
  styleUrl: './readout-header.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ReadoutHeaderComponent {
  readonly eyebrow = input<string>();
  readonly title = input.required<string>();
  /** Small badge before the title, e.g. the app (FPV/FCV) the screen belongs to. */
  readonly appBadge = input<string>();
  /** Monospace suffix, e.g. the top module or project root. */
  readonly context = input<string>();
  readonly metrics = input<readonly ReadoutMetric[]>([]);
  protected readonly statValueStyle = { 'font-size': '21px', 'line-height': '1' };
}
