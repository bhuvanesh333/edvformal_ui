import { NgStyle } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { NzCardModule } from 'ng-zorro-antd/card';

/**
 * The workspace's single container primitive: a small card with the
 * flex/overflow behaviour every screen needs. Slots: `[panelIcon]`,
 * `[panelExtra]`, and the default body.
 */
@Component({
  selector: 'app-panel',
  imports: [NgStyle, NzCardModule],
  templateUrl: './panel.component.html',
  styleUrl: './panel.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PanelComponent {
  readonly title = input.required<string>();
  readonly subtitle = input<string>();
  /** Fill the remaining flex space and scroll internally. */
  readonly fill = input(false);
  /** Remove body padding — for tables and canvases. */
  readonly flush = input(false);
  readonly width = input<number | string>();
  readonly height = input<number | string>();
  /** Let the body scroll instead of clipping. */
  readonly scroll = input(true);

  protected readonly cardStyle = computed(() => ({
    width: this.css(this.width()),
    height: this.css(this.height()),
  }));
  protected readonly bodyStyle = computed(() => ({
    padding: this.flush() ? '0' : '12px',
    flex: '1',
    'min-height': '0',
    overflow: this.scroll() ? 'auto' : 'hidden',
    display: 'flex',
    'flex-direction': 'column',
  }));

  private css(value: number | string | undefined): string | null {
    return value === undefined ? null : typeof value === 'number' ? `${value}px` : value;
  }
}
