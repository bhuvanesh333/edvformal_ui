import { randomId } from '../../../../shared/utils/id';
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  ElementRef,
  HostListener,
  inject,
  input,
  output,
  signal,
  viewChild,
} from '@angular/core';
import { FormsModule } from '@angular/forms';
import { NzButtonModule } from 'ng-zorro-antd/button';
import { NzIconModule } from 'ng-zorro-antd/icon';
import { NzInputModule } from 'ng-zorro-antd/input';
import { NzInputNumberModule } from 'ng-zorro-antd/input-number';
import { NzModalModule } from 'ng-zorro-antd/modal';
import { NzTooltipModule } from 'ng-zorro-antd/tooltip';
import type {
  Annotation,
  AnnotationExport,
  AnnotationPoint,
  AnnotationTool,
  WaveformSnapshot,
} from '@core/domain/models/annotation';
import { ANNOTATION_COLORS } from '@core/domain/models/annotation';
import {
  arrowHeadPoints,
  freehandPoints,
  hitTest,
  isDegenerate,
  normalizeAnnotation,
  normalizeBox,
  pointInImageSpace,
  textBounds,
  textLines,
  translateAnnotation,
} from '@core/services/annotation/annotationGeometry';
import { ThemeStateService } from '@features/settings/theme-state.service';
import { renderAnnotatedImage } from '../annotationExport';

type Box = { x: number; y: number; width: number; height: number };
type Gesture = {
  pointer: number;
  kind: 'draw' | 'move' | 'resize';
  start: AnnotationPoint;
  item: Annotation;
  before: readonly Annotation[];
  handle?: string;
  bounds?: Box;
};

@Component({
  selector: 'app-waveform-annotator',
  imports: [
    FormsModule,
    NzButtonModule,
    NzIconModule,
    NzInputModule,
    NzInputNumberModule,
    NzModalModule,
    NzTooltipModule,
  ],
  templateUrl: './waveform-annotator.component.html',
  styleUrl: './waveform-annotator.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class WaveformAnnotatorComponent {
  readonly snapshot = input.required<WaveformSnapshot>();
  readonly saved = output<AnnotationExport>();
  readonly cancelled = output<void>();
  readonly theme = inject(ThemeStateService);
  readonly imageHost = viewChild.required<ElementRef<HTMLDivElement>>('imageHost');
  readonly toolList: readonly { value: AnnotationTool; icon: string | null; label: string }[] = [
    { value: 'select', icon: 'select', label: 'Select and move' },
    { value: 'freehand', icon: 'edit', label: 'Freehand' },
    { value: 'rect', icon: 'border', label: 'Rectangle' },
    { value: 'ellipse', icon: null, label: 'Ellipse' },
    { value: 'arrow', icon: 'arrow-right', label: 'Arrow' },
    { value: 'text', icon: 'font-size', label: 'Text' },
  ];
  readonly colors = ANNOTATION_COLORS;
  readonly tool = signal<AnnotationTool>('select');
  readonly color = signal('#e5484d');
  readonly stroke = signal(3);
  readonly fontSize = signal(20);
  readonly text = signal('Note');
  readonly description = signal('');
  readonly annotations = signal<readonly Annotation[]>([]);
  readonly selectedId = signal<string | null>(null);
  readonly busy = signal(false);
  readonly error = signal('');
  readonly history = signal<readonly (readonly Annotation[])[]>([]);
  readonly redoHistory = signal<readonly (readonly Annotation[])[]>([]);
  readonly selected = computed(
    () => this.annotations().find((item) => item.id === this.selectedId()) ?? null,
  );
  readonly contentHeight = computed(() => this.snapshot().contentImageHeight || this.snapshot().imageHeight);
  readonly bounds = computed(() => {
    const item = this.selected();
    return item ? this.boundsFor(item) : null;
  });
  readonly handles = computed(() => {
    const box = this.bounds();
    if (!box) return [];
    return [
      { id: 'nw', x: box.x, y: box.y },
      { id: 'n', x: box.x + box.width / 2, y: box.y },
      { id: 'ne', x: box.x + box.width, y: box.y },
      { id: 'e', x: box.x + box.width, y: box.y + box.height / 2 },
      { id: 'se', x: box.x + box.width, y: box.y + box.height },
      { id: 's', x: box.x + box.width / 2, y: box.y + box.height },
      { id: 'sw', x: box.x, y: box.y + box.height },
      { id: 'w', x: box.x, y: box.y + box.height / 2 },
    ];
  });
  readonly head = arrowHeadPoints;
  readonly freehand = freehandPoints;
  readonly lines = textLines;
  readonly box = normalizeBox;
  private gesture: Gesture | null = null;
  private initialized = false;
  ngOnInit(): void {
    this.initialize();
  }
  initialize(): void {
    if (this.initialized) return;
    this.initialized = true;
    this.description.set(this.snapshot().description);
  }
  private point(event: PointerEvent): AnnotationPoint | null {
    const rect = this.imageHost().nativeElement.getBoundingClientRect();
    const point = pointInImageSpace(
      event.clientX,
      event.clientY,
      rect,
      this.snapshot().imageWidth,
      this.contentHeight(),
    );
    return point
      ? {
          x: Math.max(0, Math.min(this.snapshot().imageWidth, point.x)),
          y: Math.max(0, Math.min(this.contentHeight(), point.y)),
        }
      : null;
  }
  down(event: PointerEvent, handle?: string): void {
    if (event.button !== 0) return;
    this.initialize();
    const point = this.point(event);
    if (!point) return;
    event.preventDefault();
    const before = this.annotations();
    let item: Annotation;
    let kind: Gesture['kind'];
    if (handle) {
      const selected = this.selected();
      if (!selected) return;
      item = selected;
      kind = 'resize';
    } else if (this.tool() === 'select') {
      const selected = hitTest(before, point.x, point.y);
      this.selectedId.set(selected?.id ?? null);
      if (!selected) return;
      item = selected;
      kind = 'move';
      this.color.set(selected.color);
      this.stroke.set(selected.strokeWidth);
      if (selected.kind === 'text') {
        this.text.set(selected.text);
        this.fontSize.set(selected.fontSize);
      }
    } else {
      const base = { id: randomId(), color: this.color(), strokeWidth: this.stroke() };
      switch (this.tool()) {
        case 'text':
          if (!this.text().trim()) return;
          item = {
            ...base,
            kind: 'text',
            x: point.x,
            y: point.y,
            text: this.text(),
            fontSize: this.fontSize(),
          };
          break;
        case 'arrow':
          item = { ...base, kind: 'arrow', x1: point.x, y1: point.y, x2: point.x, y2: point.y };
          break;
        case 'freehand':
          item = { ...base, kind: 'freehand', points: [point] };
          break;
        default:
          item = {
            ...base,
            kind: this.tool() === 'ellipse' ? 'ellipse' : 'rect',
            x: point.x,
            y: point.y,
            width: 0,
            height: 0,
          };
      }
      kind = 'draw';
      this.annotations.set([...before, item]);
      this.selectedId.set(item.id);
    }
    this.gesture = {
      pointer: event.pointerId,
      kind,
      start: point,
      item,
      before,
      ...(handle ? { handle, bounds: this.boundsFor(item) } : {}),
    };
    (event.currentTarget as SVGElement).setPointerCapture(event.pointerId);
  }
  move(event: PointerEvent): void {
    const gesture = this.gesture;
    if (!gesture || gesture.pointer !== event.pointerId) return;
    const point = this.point(event);
    if (!point) return;
    const dx = point.x - gesture.start.x;
    const dy = point.y - gesture.start.y;
    let item: Annotation;
    if (gesture.kind === 'move') item = translateAnnotation(gesture.item, dx, dy);
    else if (gesture.kind === 'resize')
      item = this.resize(gesture.item, gesture.bounds!, gesture.handle!, dx, dy);
    else {
      const original = gesture.item;
      switch (original.kind) {
        case 'arrow':
          item = { ...original, x2: point.x, y2: point.y };
          break;
        case 'freehand': {
          const current = this.annotations().find((item) => item.id === original.id);
          item = {
            ...original,
            points: [...(current?.kind === 'freehand' ? current.points : original.points), point],
          };
          break;
        }
        case 'text':
          item = original;
          break;
        default:
          item = { ...original, width: dx, height: dy };
      }
    }
    this.annotations.update((items) => items.map((current) => (current.id === item.id ? item : current)));
  }
  up(event: PointerEvent, cancel = false): void {
    const gesture = this.gesture;
    if (!gesture || gesture.pointer !== event.pointerId) return;
    this.gesture = null;
    if (cancel) this.annotations.set(gesture.before);
    else {
      this.annotations.update((items) =>
        items
          .filter((item) => item.id !== gesture.item.id || !isDegenerate(item))
          .map((item) => (item.id === gesture.item.id ? normalizeAnnotation(item) : item)),
      );
      if (JSON.stringify(this.annotations()) !== JSON.stringify(gesture.before)) {
        this.history.update((items) => [...items, gesture.before]);
        this.redoHistory.set([]);
      }
    }
    const target = event.currentTarget as SVGElement;
    if (target.hasPointerCapture(event.pointerId)) target.releasePointerCapture(event.pointerId);
  }
  private boundsFor(item: Annotation): Box {
    if (item.kind === 'text') return textBounds(item);
    if (item.kind === 'rect' || item.kind === 'ellipse') return normalizeBox(item);
    const points =
      item.kind === 'arrow'
        ? [
            { x: item.x1, y: item.y1 },
            { x: item.x2, y: item.y2 },
          ]
        : item.kind === 'freehand'
          ? item.points
          : [];
    const xs = points.map((point) => point.x);
    const ys = points.map((point) => point.y);
    const x = Math.min(...xs);
    const y = Math.min(...ys);
    return { x, y, width: Math.max(...xs) - x, height: Math.max(...ys) - y };
  }
  private resize(item: Annotation, box: Box, handle: string, dx: number, dy: number): Annotation {
    let left = box.x;
    let top = box.y;
    let right = box.x + box.width;
    let bottom = box.y + box.height;
    if (handle.includes('w')) left += dx;
    if (handle.includes('e')) right += dx;
    if (handle.includes('n')) top += dy;
    if (handle.includes('s')) bottom += dy;
    const width = Math.max(1, right - left);
    const height = Math.max(1, bottom - top);
    if (item.kind === 'rect' || item.kind === 'ellipse') return { ...item, x: left, y: top, width, height };
    if (item.kind === 'text') {
      const scale = Math.max(width / Math.max(1, box.width), height / Math.max(1, box.height));
      const fontSize = Math.max(6, Math.min(200, item.fontSize * scale));
      return { ...item, x: left, y: top + fontSize, fontSize };
    }
    const transform = (x: number, y: number) => ({
      x: left + ((x - box.x) * width) / Math.max(1, box.width),
      y: top + ((y - box.y) * height) / Math.max(1, box.height),
    });
    if (item.kind === 'freehand')
      return { ...item, points: item.points.map((point) => transform(point.x, point.y)) };
    if (item.kind === 'arrow') {
      const a = transform(item.x1, item.y1);
      const b = transform(item.x2, item.y2);
      return { ...item, x1: a.x, y1: a.y, x2: b.x, y2: b.y };
    }
    return item;
  }
  private commit(update: (items: readonly Annotation[]) => readonly Annotation[]): void {
    const before = this.annotations();
    const next = update(before);
    if (next === before) return;
    this.history.update((items) => [...items, before]);
    this.redoHistory.set([]);
    this.annotations.set(next);
  }
  setColor(value: string): void {
    this.color.set(value);
    const id = this.selectedId();
    if (id) this.commit((items) => items.map((item) => (item.id === id ? { ...item, color: value } : item)));
  }
  setStroke(value: number): void {
    if (!Number.isFinite(value) || value < 1) return;
    this.stroke.set(value);
    const id = this.selectedId();
    if (id)
      this.commit((items) => items.map((item) => (item.id === id ? { ...item, strokeWidth: value } : item)));
  }
  setFont(value: number): void {
    if (!Number.isFinite(value) || value < 6) return;
    this.fontSize.set(value);
    const id = this.selectedId();
    if (id)
      this.commit((items) =>
        items.map((item) => (item.id === id && item.kind === 'text' ? { ...item, fontSize: value } : item)),
      );
  }
  setText(value: string): void {
    this.text.set(value);
    const id = this.selectedId();
    if (id)
      this.commit((items) =>
        items.map((item) => (item.id === id && item.kind === 'text' ? { ...item, text: value } : item)),
      );
  }
  remove(): void {
    const id = this.selectedId();
    if (!id) return;
    this.commit((items) => items.filter((item) => item.id !== id));
    this.selectedId.set(null);
  }
  clear(): void {
    if (this.annotations().length) this.commit(() => []);
    this.selectedId.set(null);
  }
  undo(): void {
    const previous = this.history().at(-1);
    if (!previous) return;
    this.redoHistory.update((items) => [...items, this.annotations()]);
    this.history.update((items) => items.slice(0, -1));
    this.annotations.set(previous);
  }
  redo(): void {
    const next = this.redoHistory().at(-1);
    if (!next) return;
    this.history.update((items) => [...items, this.annotations()]);
    this.redoHistory.update((items) => items.slice(0, -1));
    this.annotations.set(next);
  }
  async save(): Promise<void> {
    if (this.busy()) return;
    this.initialize();
    this.busy.set(true);
    this.error.set('');
    try {
      const snapshot = this.snapshot();
      const palette = this.theme.active().palette;
      const result = await renderAnnotatedImage({
        imageDataUrl: snapshot.imageDataUrl,
        imageWidth: snapshot.imageWidth,
        imageHeight: snapshot.imageHeight,
        contentImageHeight: snapshot.contentImageHeight,
        annotations: this.annotations(),
        description: this.description(),
        panelPalette: {
          background: palette.surface,
          border: palette.border,
          label: palette.primary,
          text: palette.text,
        },
      });
      this.saved.emit(result);
    } catch (cause) {
      this.error.set(cause instanceof Error ? cause.message : 'Could not export annotations.');
    } finally {
      this.busy.set(false);
    }
  }
  @HostListener('window:keydown', ['$event']) keydown(event: KeyboardEvent): void {
    if (event.key === 'Escape' && !this.busy()) {
      event.preventDefault();
      this.cancelled.emit();
      return;
    }
    if (
      event.target instanceof HTMLInputElement ||
      event.target instanceof HTMLTextAreaElement ||
      event.target instanceof HTMLSelectElement
    )
      return;
    if (event.key === 'Delete' || event.key === 'Backspace') {
      event.preventDefault();
      this.remove();
    }
    if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'z') {
      event.preventDefault();
      event.stopPropagation();
      if (event.shiftKey) this.redo();
      else this.undo();
    }
  }
}
