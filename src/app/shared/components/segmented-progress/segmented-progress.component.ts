import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { NzTooltipModule } from 'ng-zorro-antd/tooltip';
import type { ProofProgressBreakdown } from '@core/domain/models/proof';

/** Four-segment proof progress bar (proven / falsified / undetermined / running). */
@Component({
  selector: 'app-segmented-progress',
  imports: [NzTooltipModule],
  templateUrl: './segmented-progress.component.html',
  styleUrl: './segmented-progress.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SegmentedProgressComponent {
  readonly breakdown = input.required<ProofProgressBreakdown>();
  readonly width = input(170);
  readonly height = input(9);
  readonly segments = computed(() => {
    const b = this.breakdown();
    return [
      { key: 'proven', label: 'Proven', fraction: b.proven, color: 'var(--edv-success)' },
      { key: 'falsified', label: 'Falsified', fraction: b.falsified, color: 'var(--edv-error)' },
      { key: 'undetermined', label: 'Undetermined', fraction: b.undetermined, color: 'var(--edv-warning)' },
      { key: 'running', label: 'Running', fraction: b.running, color: 'var(--edv-neutral)' },
    ].map((s) => ({ ...s, percent: Math.max(0, Math.min(100, s.fraction * 100)) }));
  });
  readonly title = computed(() =>
    this.segments()
      .map((s) => `${s.label} ${Math.round(s.fraction * 100)}%`)
      .join(' · '),
  );
}
