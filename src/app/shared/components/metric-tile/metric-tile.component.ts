import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { NzCardModule } from 'ng-zorro-antd/card';
import { NzProgressModule } from 'ng-zorro-antd/progress';

export type MetricTone = 'success' | 'error' | 'warning' | 'info' | 'neutral';
const TONE_STROKE: Readonly<Record<MetricTone, string>> = {
  success: 'var(--edv-success)',
  error: 'var(--edv-error)',
  warning: 'var(--edv-warning)',
  info: 'var(--edv-info)',
  neutral: 'var(--edv-neutral)',
};

/** Large single-number tile used by the coverage dashboard and profiler. */
@Component({
  selector: 'app-metric-tile',
  imports: [NzCardModule, NzProgressModule],
  templateUrl: './metric-tile.component.html',
  styleUrl: './metric-tile.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class MetricTileComponent {
  readonly label = input.required<string>();
  readonly value = input.required<number | string>();
  /** Share of the total, 0..100 — drives the footer bar and corner percentage. */
  readonly percent = input<number>();
  readonly tone = input<MetricTone>('neutral');
  readonly stroke = computed(() => TONE_STROKE[this.tone()]);
  readonly rounded = computed(() => Math.round(this.percent() ?? 0));
}
