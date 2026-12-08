import { ChangeDetectionStrategy, Component, input, output, signal } from '@angular/core';
import { NzIconModule } from 'ng-zorro-antd/icon';

/** Floating, draggable panel with a property's SVA text over the schematic. */
@Component({
  selector: 'app-property-info-panel',
  standalone: true,
  imports: [NzIconModule],
  templateUrl: './property-info-panel.component.html',
  styleUrl: './property-info-panel.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PropertyInfoPanelComponent {
  readonly name = input('');
  readonly definition = input('');
  readonly closed = output<void>();
  readonly position = signal({ x: 16, y: 56 });
  private drag: {
    startX: number;
    startY: number;
    originX: number;
    originY: number;
    pointerId: number;
  } | null = null;
  down(event: PointerEvent): void {
    (event.currentTarget as HTMLElement).setPointerCapture(event.pointerId);
    const { x, y } = this.position();
    this.drag = {
      startX: event.clientX,
      startY: event.clientY,
      originX: x,
      originY: y,
      pointerId: event.pointerId,
    };
  }
  move(event: PointerEvent): void {
    const drag = this.drag;
    if (!drag) return;
    this.position.set({
      x: drag.originX + (event.clientX - drag.startX),
      y: drag.originY + (event.clientY - drag.startY),
    });
  }
  end(event: PointerEvent): void {
    if (this.drag) (event.currentTarget as HTMLElement).releasePointerCapture(this.drag.pointerId);
    this.drag = null;
  }
}
