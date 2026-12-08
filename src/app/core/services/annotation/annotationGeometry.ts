import {
  ARROW_HEAD_SCALE,
  MIN_ANNOTATION_SIZE,
  type Annotation,
  type ArrowAnnotation,
  type FreehandAnnotation,
  type TextAnnotation,
} from '../../domain/models/annotation';

/**
 * Annotation geometry: normalisation, hit testing and shape maths.
 *
 * Kept free of any rendering concern so the same functions serve the SVG
 * editing surface and the canvas export, and so hit testing is testable
 * without a DOM.
 */

/** Normalises a dragged box so width and height are never negative. */
export function normalizeBox(box: {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}): { x: number; y: number; width: number; height: number } {
  return {
    x: box.width < 0 ? box.x + box.width : box.x,
    y: box.height < 0 ? box.y + box.height : box.y,
    width: Math.abs(box.width),
    height: Math.abs(box.height),
  };
}

export function distanceToLineSegment(
  x: number,
  y: number,
  x1: number,
  y1: number,
  x2: number,
  y2: number,
): number {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const lengthSquared = dx * dx + dy * dy;
  if (!lengthSquared) return Math.hypot(x - x1, y - y1);

  const t = Math.max(0, Math.min(1, ((x - x1) * dx + (y - y1) * dy) / lengthSquared));
  return Math.hypot(x - (x1 + t * dx), y - (y1 + t * dy));
}

export function freehandHit(x: number, y: number, item: FreehandAnnotation, slack: number): boolean {
  if (item.points.length === 0) return false;
  if (item.points.length === 1) {
    return Math.hypot(x - item.points[0].x, y - item.points[0].y) <= slack;
  }

  return item.points.slice(1).some((end, index) => {
    const start = item.points[index];
    return distanceToLineSegment(x, y, start.x, start.y, end.x, end.y) <= slack;
  });
}

export const textLines = (item: TextAnnotation): string[] => item.text.split('\n');

/** Approximate text extent, from the monospace-ish advance of the label font. */
export function textBounds(item: TextAnnotation): {
  x: number;
  y: number;
  width: number;
  height: number;
} {
  const lines = textLines(item);
  const widest = Math.max(0, ...lines.map((line) => line.length));

  return {
    x: item.x,
    y: item.y - item.fontSize,
    width: widest * item.fontSize * 0.6,
    height: lines.length * item.fontSize * 1.25,
  };
}

/**
 * Topmost annotation under a point — later shapes win, since they are drawn
 * last. Slack scales with stroke width so a thin line is still grabbable.
 */
export function hitTest(annotations: readonly Annotation[], x: number, y: number): Annotation | null {
  for (let index = annotations.length - 1; index >= 0; index -= 1) {
    const item = annotations[index];
    const slack = Math.max(6, item.strokeWidth * 2);

    if (item.kind === 'arrow') {
      if (distanceToLineSegment(x, y, item.x1, item.y1, item.x2, item.y2) <= slack) return item;
      continue;
    }

    if (item.kind === 'freehand') {
      if (freehandHit(x, y, item, slack)) return item;
      continue;
    }

    if (item.kind === 'text') {
      const bounds = textBounds(item);
      if (
        x >= bounds.x - 4 &&
        x <= bounds.x + bounds.width + 4 &&
        y >= bounds.y &&
        y <= bounds.y + bounds.height
      ) {
        return item;
      }
      continue;
    }

    const box = normalizeBox(item);
    if (
      x >= box.x - slack &&
      x <= box.x + box.width + slack &&
      y >= box.y - slack &&
      y <= box.y + box.height + slack
    ) {
      return item;
    }
  }
  return null;
}

/** The three points of an arrow head, as an SVG `points` string. */
export function arrowHeadPoints(item: ArrowAnnotation): string {
  const angle = Math.atan2(item.y2 - item.y1, item.x2 - item.x1);
  const size = item.strokeWidth * ARROW_HEAD_SCALE;
  const left = angle + Math.PI - Math.PI / 7;
  const right = angle + Math.PI + Math.PI / 7;

  return [
    `${item.x2},${item.y2}`,
    `${item.x2 + Math.cos(left) * size},${item.y2 + Math.sin(left) * size}`,
    `${item.x2 + Math.cos(right) * size},${item.y2 + Math.sin(right) * size}`,
  ].join(' ');
}

export const freehandPoints = (item: FreehandAnnotation): string =>
  item.points.map((point) => `${point.x},${point.y}`).join(' ');

/** Moves any shape by a delta, whatever its coordinate shape. */
export function translateAnnotation(item: Annotation, dx: number, dy: number): Annotation {
  if (item.kind === 'arrow') {
    return {
      ...item,
      x1: item.x1 + dx,
      y1: item.y1 + dy,
      x2: item.x2 + dx,
      y2: item.y2 + dy,
    };
  }
  if (item.kind === 'freehand') {
    return {
      ...item,
      points: item.points.map((point) => ({
        x: point.x + dx,
        y: point.y + dy,
      })),
    };
  }
  return { ...item, x: item.x + dx, y: item.y + dy };
}

/** True when a just-drawn shape is too small to keep. */
export function isDegenerate(item: Annotation): boolean {
  if (item.kind === 'arrow') {
    return Math.hypot(item.x2 - item.x1, item.y2 - item.y1) < MIN_ANNOTATION_SIZE;
  }
  if (item.kind === 'freehand') return item.points.length < 2;
  if (item.kind === 'text') return false;

  return Math.abs(item.width) < MIN_ANNOTATION_SIZE || Math.abs(item.height) < MIN_ANNOTATION_SIZE;
}

/** Rounds to two decimals; see `pointInImageSpace`. */
const round = (value: number) => Math.round(value * 100) / 100;

/**
 * Converts a screen position into image pixels.
 *
 * Rounded to two decimals because the scale division otherwise leaves float
 * dust — a 110px drag lands on 110.00000000000001 — which accumulates through
 * move and resize and shows up in exported geometry.
 */
export function pointInImageSpace(
  clientX: number,
  clientY: number,
  rect: {
    readonly left: number;
    readonly top: number;
    readonly width: number;
    readonly height: number;
  },
  imageWidth: number,
  imageHeight: number,
): { x: number; y: number } | null {
  if (!rect.width || !rect.height) return null;

  return {
    x: round(((clientX - rect.left) / rect.width) * imageWidth),
    y: round(((clientY - rect.top) / rect.height) * imageHeight),
  };
}

/** Normalises boxes so a later resize always starts from a positive box. */
export function normalizeAnnotation(item: Annotation): Annotation {
  return item.kind === 'rect' || item.kind === 'ellipse' ? { ...item, ...normalizeBox(item) } : item;
}
