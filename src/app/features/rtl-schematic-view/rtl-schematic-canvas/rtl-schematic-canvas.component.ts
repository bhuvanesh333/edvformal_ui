import { NgTemplateOutlet } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  ElementRef,
  HostListener,
  inject,
  input,
  output,
  signal,
  viewChild,
} from '@angular/core';
import type { DiagramLayout, DiagramNode } from '@core/domain/models/schematic';
import { gateShape, gateShapeKind } from '@core/services/schematic/gateShapes';
import { gateFrame, gateBoundaryPath } from '@core/services/schematic/gateExpansion';
import { nodeBodyBox } from '@core/services/schematic/schematicText';
import { RtlSchematicStateService } from '../rtl-schematic-state.service';
@Component({
  selector: 'app-rtl-schematic-canvas',
  standalone: true,
  imports: [NgTemplateOutlet],
  templateUrl: './rtl-schematic-canvas.component.html',
  styleUrl: './rtl-schematic-canvas.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class RtlSchematicCanvasComponent {
  readonly state = inject(RtlSchematicStateService);
  readonly layout = input.required<DiagramLayout>();
  readonly source = output<DiagramNode>();
  readonly viewport = viewChild<ElementRef<SVGSVGElement>>('viewport');
  readonly scale = signal(1);
  readonly offset = signal({ x: 0, y: 0 });
  readonly transform = computed(
    () => `translate(${this.offset().x},${this.offset().y}) scale(${this.scale()})`,
  );
  readonly context = signal<{ x: number; y: number; path: string; node: DiagramNode; module: string } | null>(
    null,
  );
  private drag: {
    id: number;
    x: number;
    y: number;
    offset: { x: number; y: number };
    moved: boolean;
  } | null = null;
  private suppressClick = false;
  private initialized = false;
  constructor() {
    effect(() => {
      const graph = this.layout();
      if (!this.initialized && this.viewport()) {
        this.initialized = true;
        this.fit();
      }
      void graph;
    });
    effect(() => {
      const focus = this.state.focus();
      if (focus) this.focusPath(focus.path);
    });
  }
  readonly frame = gateFrame;
  readonly boundary = gateBoundaryPath;
  readonly body = nodeBodyBox;
  shape(node: DiagramNode) {
    const kind = node.symbol === 'gate' ? gateShapeKind(node.cellType) : null;
    const box = nodeBodyBox(node.width, node.pins);
    return kind ? gateShape(kind, box.x, box.width, node.height) : null;
  }
  mux(node: DiagramNode): string {
    const box = nodeBodyBox(node.width, node.pins);
    const height = node.pins.find((pin) => pin.side === 'bottom')?.y ?? node.height;
    return `M ${box.x} 0 L ${box.x + box.width} 12 L ${box.x + box.width} ${height - 12} L ${box.x} ${height} Z`;
  }
  click(event: Event, path: string, node: DiagramNode, module: string, parent: string): void {
    event.stopPropagation();
    if (this.suppressClick) {
      this.suppressClick = false;
      return;
    }
    this.context.set(null);
    this.state.select(path, node, module, parent);
  }
  menu(event: MouseEvent, path: string, node: DiagramNode, module: string): void {
    event.preventDefault();
    event.stopPropagation();
    this.context.set({
      x: Math.min(event.clientX, window.innerWidth - 220),
      y: Math.min(event.clientY, window.innerHeight - 180),
      path,
      node,
      module,
    });
  }
  @HostListener('document:click') closeMenu(): void {
    this.context.set(null);
  }
  @HostListener('document:keydown.escape') escape(): void {
    this.context.set(null);
  }
  backgroundClick(): void {
    this.suppressClick = false;
  }
  fit(): void {
    const graph = this.layout();
    this.fitBox(0, 0, graph.width, graph.height);
  }
  private fitBox(x: number, y: number, width: number, height: number): void {
    const box = this.viewport()?.nativeElement.getBoundingClientRect();
    if (!box) return;
    const scale = Math.max(
      0.2,
      Math.min(4, (box.width - 48) / Math.max(1, width), (box.height - 48) / Math.max(1, height)),
    );
    this.scale.set(scale);
    this.offset.set({
      x: (box.width - width * scale) / 2 - x * scale,
      y: (box.height - height * scale) / 2 - y * scale,
    });
  }
  focusPath(path: string): void {
    const ancestor = path.split('/')[0];
    const node = this.layout().nodes.find((node) => node.id === ancestor);
    if (node) this.fitBox(node.x, node.y, node.width, node.height);
  }
  zoom(factor: number, x?: number, y?: number): void {
    const box = this.viewport()?.nativeElement.getBoundingClientRect();
    if (!box) return;
    const cx = x ?? box.width / 2,
      cy = y ?? box.height / 2;
    const old = this.scale(),
      next = Math.max(0.2, Math.min(4, old * factor));
    const ratio = next / old;
    this.offset.update((offset) => ({ x: cx - (cx - offset.x) * ratio, y: cy - (cy - offset.y) * ratio }));
    this.scale.set(next);
  }
  wheel(event: WheelEvent): void {
    event.preventDefault();
    const box = this.viewport()?.nativeElement.getBoundingClientRect();
    if (box) this.zoom(event.deltaY < 0 ? 1.1 : 1 / 1.1, event.clientX - box.left, event.clientY - box.top);
  }
  down(event: PointerEvent): void {
    if (event.button !== 0) return;
    this.context.set(null);
    this.drag = {
      id: event.pointerId,
      x: event.clientX,
      y: event.clientY,
      offset: this.offset(),
      moved: false,
    };
  }
  move(event: PointerEvent): void {
    const drag = this.drag;
    if (!drag || event.pointerId !== drag.id) return;
    const dx = event.clientX - drag.x,
      dy = event.clientY - drag.y;
    if (!drag.moved && Math.abs(dx) + Math.abs(dy) > 4) {
      drag.moved = true;
      (event.currentTarget as SVGSVGElement).setPointerCapture(event.pointerId);
    }
    if (drag.moved) this.offset.set({ x: drag.offset.x + dx, y: drag.offset.y + dy });
  }
  up(event: PointerEvent): void {
    if (this.drag?.id !== event.pointerId) return;
    this.suppressClick = this.drag.moved;
    this.drag = null;
  }
  key(event: KeyboardEvent): void {
    const delta = 40;
    switch (event.key) {
      case '+':
      case '=':
        this.zoom(1.25);
        break;
      case '-':
        this.zoom(0.8);
        break;
      case 'Home':
        this.fit();
        break;
      case 'ArrowLeft':
        this.offset.update((p) => ({ ...p, x: p.x + delta }));
        break;
      case 'ArrowRight':
        this.offset.update((p) => ({ ...p, x: p.x - delta }));
        break;
      case 'ArrowUp':
        this.offset.update((p) => ({ ...p, y: p.y + delta }));
        break;
      case 'ArrowDown':
        this.offset.update((p) => ({ ...p, y: p.y - delta }));
        break;
      default:
        return;
    }
    event.preventDefault();
  }
}
