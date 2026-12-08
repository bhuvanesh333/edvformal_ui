import {
  ChangeDetectionStrategy,
  Component,
  computed,
  ElementRef,
  inject,
  output,
  signal,
  viewChild,
} from '@angular/core';
import { NzButtonModule } from 'ng-zorro-antd/button';
import { NzIconModule } from 'ng-zorro-antd/icon';
import { NzTooltipModule } from 'ng-zorro-antd/tooltip';
import { TracePanelStateService } from '../trace-panel-state.service';
import { WaveformScreenComponent } from '../waveform-screen/waveform-screen.component';
const EXCLUDED =
  'button, a, input, textarea, select, canvas, [role="button"], [draggable="true"], [contenteditable], .ant-splitter-bar, .wave-row, .rtl-occurrence-row, .ant-dropdown, .ant-dropdown-trigger, .ant-tooltip';
let nextZIndex = 25;
@Component({
  selector: 'app-cex-panel',
  imports: [NzButtonModule, NzIconModule, NzTooltipModule, WaveformScreenComponent],
  templateUrl: './cex-panel.component.html',
  styleUrl: './cex-panel.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class CexPanelComponent {
  readonly state = inject(TracePanelStateService);
  readonly closed = output<void>();
  readonly panel = viewChild.required<ElementRef<HTMLDivElement>>('panel');
  readonly position = signal<{ left: number; top: number } | null>(null);
  readonly zIndex = signal(nextZIndex++);
  readonly dockedPosition = computed(() => (this.state.mode() === 'docked' ? this.position() : null));
  private drag: { pointer: number; x: number; y: number; left: number; top: number } | null = null;
  raise(): void {
    this.zIndex.set(nextZIndex++);
  }
  start(event: PointerEvent): void {
    if (this.state.mode() !== 'docked' || event.button !== 0 || (event.target as Element).closest(EXCLUDED))
      return;
    event.preventDefault();
    const rect = this.panel().nativeElement.getBoundingClientRect();
    this.drag = {
      pointer: event.pointerId,
      x: event.clientX,
      y: event.clientY,
      left: rect.left,
      top: rect.top,
    };
    (event.currentTarget as HTMLElement).setPointerCapture(event.pointerId);
  }
  move(event: PointerEvent): void {
    const drag = this.drag;
    if (!drag || drag.pointer !== event.pointerId) return;
    this.position.set({
      left: Math.max(0, Math.min(window.innerWidth - 220, drag.left + event.clientX - drag.x)),
      top: Math.max(36, Math.min(window.innerHeight - 70, drag.top + event.clientY - drag.y)),
    });
  }
  end(event: PointerEvent): void {
    if (this.drag?.pointer !== event.pointerId) return;
    this.drag = null;
    const target = event.currentTarget as HTMLElement;
    if (target.hasPointerCapture(event.pointerId)) target.releasePointerCapture(event.pointerId);
  }
  close(): void {
    this.state.close();
    this.closed.emit();
  }
}
