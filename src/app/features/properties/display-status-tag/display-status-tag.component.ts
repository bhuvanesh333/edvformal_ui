import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';
import { parallelDisplayStatus, type ParallelPropertyResult } from '@core/domain/models';
import { NzIconModule } from 'ng-zorro-antd/icon';
import { NzTagModule } from 'ng-zorro-antd/tag';
import { DISPLAY_STATUS_PRESENTATION } from '../displayStatusPresentation';

/**
 * A result's verdict tag (React `DisplayStatusTag`). With `clickable` set — a
 * falsified result with a trace — clicking it opens the counterexample.
 */
@Component({
  selector: 'app-display-status-tag',
  standalone: true,
  imports: [NzIconModule, NzTagModule],
  template: `
    <nz-tag
      [nzColor]="presentation().color"
      [style.margin-inline-end.px]="0"
      [style.cursor]="clickable() ? 'pointer' : null"
      [attr.title]="clickable() ? 'View counterexample' : null"
      (click)="onClick($event)"
    >
      @if (status() === 'running') {
        <nz-icon
          nzType="loading"
          nzTheme="outline"
          [nzSpin]="true"
          aria-hidden="true"
          style="margin-inline-end: 4px"
        />
      } @else {
        <span aria-hidden="true">{{ presentation().glyph }} </span>
      }
      {{ presentation().label }}
    </nz-tag>
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DisplayStatusTagComponent {
  readonly result = input.required<ParallelPropertyResult>();
  readonly clickable = input(false);
  readonly openCex = output<void>();
  readonly status = computed(() => parallelDisplayStatus(this.result()));
  readonly presentation = computed(() => DISPLAY_STATUS_PRESENTATION[this.status()]);

  onClick(event: MouseEvent): void {
    if (!this.clickable()) return;
    event.stopPropagation();
    this.openCex.emit();
  }
}
