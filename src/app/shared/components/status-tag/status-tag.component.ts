import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { NzTagModule } from 'ng-zorro-antd/tag';
import { NzTooltipModule } from 'ng-zorro-antd/tooltip';
import type { ProofStatus } from '@core/domain/enums';
import { STATUS_PRESENTATION } from '@shared/constants';

/** Shape-coded proof-status chip: the glyph carries the same information as the colour. */
@Component({
  selector: 'app-status-tag',
  imports: [NzTagModule, NzTooltipModule],
  templateUrl: './status-tag.component.html',
  styleUrl: './status-tag.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class StatusTagComponent {
  readonly status = input.required<ProofStatus>();
  /** Extra context shown on hover, e.g. the engine that produced the result. */
  readonly tooltip = input<string>();
  readonly showGlyph = input(true);
  readonly presentation = computed(() => STATUS_PRESENTATION[this.status()]);
}
