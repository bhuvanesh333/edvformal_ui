import {
  ChangeDetectionStrategy,
  Component,
  effect,
  ElementRef,
  input,
  signal,
  viewChild,
} from '@angular/core';
import { NzButtonModule } from 'ng-zorro-antd/button';
import { NzIconModule } from 'ng-zorro-antd/icon';
import { traceSignal, type CellPinTransition } from '@core/services/netlist/signalTrace';

const MIN_SCALE = 0.2;
const MAX_SCALE = 4;
const WHEEL_ZOOM_FACTOR = 1.1;
/** Pointer movement (px) before a press counts as a drag rather than a click. */
const DRAG_THRESHOLD_PX = 4;

const clamp = (value: number, min: number, max: number): number => Math.min(max, Math.max(min, value));
const netClassOf = (el: Element): string | undefined =>
  el
    .getAttribute('class')
    ?.split(' ')
    .find((c) => c.startsWith('net_'));

interface Drag {
  startX: number;
  startY: number;
  originX: number;
  originY: number;
  pointerId: number;
  captured: boolean;
}

/**
 * Pan/zoom viewport for a rendered netlist, with click-to-trace wires
 * (mirrors React's SchematicCanvas).
 */
@Component({
  selector: 'app-schematic-canvas',
  standalone: true,
  imports: [NzButtonModule, NzIconModule],
  templateUrl: './schematic-canvas.component.html',
  styleUrl: './schematic-canvas.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SchematicCanvasComponent {
  readonly svg = input.required<string>();
  readonly autoHighlightClasses = input<readonly string[]>([]);
  readonly coneHighlightClasses = input<readonly string[]>([]);
  readonly transitions = input<readonly CellPinTransition[]>([]);
  readonly netNames = input<ReadonlyMap<string, string>>(new Map());
  readonly content = viewChild.required<ElementRef<HTMLDivElement>>('content');
  readonly scale = signal(1);
  readonly offset = signal({ x: 0, y: 0 });
  readonly dragging = signal(false);
  private drag: Drag | null = null;
  private activeTrace: string | null = null;
  constructor() {
    // Rendered imperatively, once per svg, so later class edits survive zoom changes.
    effect(() => {
      const root = this.content().nativeElement;
      root.innerHTML = this.svg();
      this.activeTrace = null;
      this.decorate(root);
    });
    effect((onCleanup) => {
      const root = this.content().nativeElement;
      this.svg();
      const transitions = this.transitions();
      const clear = () => {
        for (const el of root.querySelectorAll('.hl-signal, .hl-signal-seq'))
          el.classList.remove('hl-signal', 'hl-signal-seq');
      };
      const onClick = (event: MouseEvent) => {
        const target = event.target;
        if (!(target instanceof Element)) return;
        const clicked = netClassOf(target);
        if (!clicked) return;
        if (this.activeTrace === clicked) {
          clear();
          this.activeTrace = null;
          return;
        }
        clear();
        const { same, sequential } = traceSignal(clicked, transitions);
        for (const el of root.querySelectorAll('line, circle')) {
          const cls = netClassOf(el);
          if (!cls) continue;
          if (same.has(cls)) el.classList.add('hl-signal');
          else if (sequential.has(cls)) el.classList.add('hl-signal-seq');
        }
        this.activeTrace = clicked;
      };
      root.addEventListener('click', onClick);
      onCleanup(() => root.removeEventListener('click', onClick));
    });
  }
  private decorate(root: HTMLElement): void {
    const names = this.netNames();
    const cone = new Set(this.coneHighlightClasses());
    const auto = new Set(this.autoHighlightClasses());
    for (const el of root.querySelectorAll('line, circle')) {
      const cls = netClassOf(el);
      const name = cls ? names.get(cls) : undefined;
      if (name) {
        const existing = el.querySelector('title');
        const title = existing ?? document.createElementNS('http://www.w3.org/2000/svg', 'title');
        if (!existing) el.appendChild(title);
        title.textContent = name;
      }
      const className = el.getAttribute('class');
      if (className && cone.has(className)) el.classList.add('hl-cone');
      if (className && auto.has(className)) el.classList.add('hl-property');
    }
  }
  zoomBy(factor: number): void {
    this.scale.update((current) => clamp(current * factor, MIN_SCALE, MAX_SCALE));
  }
  reset(): void {
    this.scale.set(1);
    this.offset.set({ x: 0, y: 0 });
  }
  wheel(event: WheelEvent): void {
    event.preventDefault();
    this.zoomBy(event.deltaY < 0 ? WHEEL_ZOOM_FACTOR : 1 / WHEEL_ZOOM_FACTOR);
  }
  down(event: PointerEvent): void {
    // Capture is deferred to the first real movement so plain clicks still reach the wire.
    const { x, y } = this.offset();
    this.drag = {
      startX: event.clientX,
      startY: event.clientY,
      originX: x,
      originY: y,
      pointerId: event.pointerId,
      captured: false,
    };
  }
  move(event: PointerEvent): void {
    const drag = this.drag;
    if (!drag) return;
    const dx = event.clientX - drag.startX;
    const dy = event.clientY - drag.startY;
    if (!drag.captured) {
      if (Math.hypot(dx, dy) < DRAG_THRESHOLD_PX) return;
      (event.currentTarget as HTMLElement).setPointerCapture(drag.pointerId);
      drag.captured = true;
      this.dragging.set(true);
    }
    this.offset.set({ x: drag.originX + dx, y: drag.originY + dy });
  }
  end(event: PointerEvent): void {
    if (this.drag?.captured) (event.currentTarget as HTMLElement).releasePointerCapture(this.drag.pointerId);
    this.drag = null;
    this.dragging.set(false);
  }
}
