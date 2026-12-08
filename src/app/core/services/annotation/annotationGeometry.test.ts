import { describe, expect, it } from 'vitest';
import type {
  Annotation,
  ArrowAnnotation,
  BoxAnnotation,
  FreehandAnnotation,
  TextAnnotation,
} from '../../domain/models/annotation';
import {
  arrowHeadPoints,
  distanceToLineSegment,
  freehandHit,
  hitTest,
  isDegenerate,
  normalizeAnnotation,
  normalizeBox,
  pointInImageSpace,
  textBounds,
  translateAnnotation,
} from './annotationGeometry';

const box = (over: Partial<BoxAnnotation> = {}): BoxAnnotation => ({
  id: 'b',
  kind: 'rect',
  x: 10,
  y: 10,
  width: 100,
  height: 50,
  color: '#f00',
  strokeWidth: 3,
  ...over,
});

const arrow = (over: Partial<ArrowAnnotation> = {}): ArrowAnnotation => ({
  id: 'a',
  kind: 'arrow',
  x1: 0,
  y1: 0,
  x2: 100,
  y2: 0,
  color: '#0f0',
  strokeWidth: 3,
  ...over,
});

const freehand = (points: { x: number; y: number }[]): FreehandAnnotation => ({
  id: 'f',
  kind: 'freehand',
  points,
  color: '#00f',
  strokeWidth: 3,
});

const text = (over: Partial<TextAnnotation> = {}): TextAnnotation => ({
  id: 't',
  kind: 'text',
  x: 20,
  y: 40,
  text: 'hello',
  fontSize: 18,
  color: '#fff',
  strokeWidth: 3,
  ...over,
});

describe('normalizeBox', () => {
  it('leaves a positive box alone', () => {
    expect(normalizeBox({ x: 5, y: 5, width: 20, height: 10 })).toEqual({
      x: 5,
      y: 5,
      width: 20,
      height: 10,
    });
  });

  it('flips a box dragged up and to the left', () => {
    expect(normalizeBox({ x: 30, y: 30, width: -20, height: -10 })).toEqual({
      x: 10,
      y: 20,
      width: 20,
      height: 10,
    });
  });

  it('handles a zero-size box', () => {
    expect(normalizeBox({ x: 1, y: 2, width: 0, height: 0 })).toEqual({
      x: 1,
      y: 2,
      width: 0,
      height: 0,
    });
  });
});

describe('distanceToLineSegment', () => {
  it('measures perpendicular distance inside the segment', () => {
    expect(distanceToLineSegment(50, 10, 0, 0, 100, 0)).toBe(10);
  });

  it('clamps to the endpoints beyond the segment', () => {
    expect(distanceToLineSegment(-10, 0, 0, 0, 100, 0)).toBe(10);
    expect(distanceToLineSegment(120, 0, 0, 0, 100, 0)).toBe(20);
  });

  it('degenerates to point distance for a zero-length segment', () => {
    expect(distanceToLineSegment(3, 4, 0, 0, 0, 0)).toBe(5);
  });
});

describe('freehandHit', () => {
  it('hits near a stroke', () => {
    expect(
      freehandHit(
        50,
        2,
        freehand([
          { x: 0, y: 0 },
          { x: 100, y: 0 },
        ]),
        6,
      ),
    ).toBe(true);
  });

  it('misses far from a stroke', () => {
    expect(
      freehandHit(
        50,
        40,
        freehand([
          { x: 0, y: 0 },
          { x: 100, y: 0 },
        ]),
        6,
      ),
    ).toBe(false);
  });

  it('treats a single point as a dot', () => {
    expect(freehandHit(2, 2, freehand([{ x: 0, y: 0 }]), 6)).toBe(true);
    expect(freehandHit(40, 40, freehand([{ x: 0, y: 0 }]), 6)).toBe(false);
  });

  it('misses an empty stroke', () => {
    expect(freehandHit(0, 0, freehand([]), 6)).toBe(false);
  });
});

describe('hitTest', () => {
  it('returns the topmost shape when they overlap', () => {
    const lower = box({ id: 'lower' });
    const upper = box({ id: 'upper' });
    expect(hitTest([lower, upper], 50, 30)?.id).toBe('upper');
  });

  it('returns null on empty space', () => {
    expect(hitTest([box()], 500, 500)).toBeNull();
  });

  it('hits a box edge within the stroke slack', () => {
    // Just outside the box, but within slack for a 3px stroke.
    expect(hitTest([box()], 8, 30)).not.toBeNull();
  });

  it('hits an arrow along its line, not in the empty corner', () => {
    expect(hitTest([arrow()], 50, 1)).not.toBeNull();
    expect(hitTest([arrow()], 50, 60)).toBeNull();
  });

  it('hits text within its approximate bounds', () => {
    const item = text();
    expect(hitTest([item], item.x + 5, item.y)).not.toBeNull();
  });

  it('scales slack with the stroke width', () => {
    const thin = box({ strokeWidth: 1 });
    const thick = box({ strokeWidth: 12 });
    // 20px outside: only the thick shape's slack reaches.
    expect(hitTest([thin], box().x - 20, 30)).toBeNull();
    expect(hitTest([thick], box().x - 20, 30)).not.toBeNull();
  });
});

describe('textBounds', () => {
  it('grows with the longest line and the line count', () => {
    const single = textBounds(text({ text: 'ab' }));
    const multi = textBounds(text({ text: 'abcd\nef' }));

    expect(multi.width).toBeGreaterThan(single.width);
    expect(multi.height).toBeGreaterThan(single.height);
  });

  it('places the box above the baseline', () => {
    const item = text();
    expect(textBounds(item).y).toBe(item.y - item.fontSize);
  });
});

describe('arrowHeadPoints', () => {
  it('emits three points starting at the tip', () => {
    const points = arrowHeadPoints(arrow()).split(' ');
    expect(points).toHaveLength(3);
    expect(points[0]).toBe('100,0');
  });

  it('scales the head with the stroke width', () => {
    const small = arrowHeadPoints(arrow({ strokeWidth: 1 })).split(' ')[1];
    const large = arrowHeadPoints(arrow({ strokeWidth: 8 })).split(' ')[1];
    expect(small).not.toBe(large);
  });
});

describe('translateAnnotation', () => {
  it('moves a box', () => {
    expect(translateAnnotation(box(), 5, -5)).toMatchObject({ x: 15, y: 5 });
  });

  it('moves both arrow endpoints', () => {
    expect(translateAnnotation(arrow(), 10, 10)).toMatchObject({
      x1: 10,
      y1: 10,
      x2: 110,
      y2: 10,
    });
  });

  it('moves every freehand point', () => {
    const moved = translateAnnotation(
      freehand([
        { x: 0, y: 0 },
        { x: 10, y: 10 },
      ]),
      3,
      4,
    );
    expect((moved as FreehandAnnotation).points).toEqual([
      { x: 3, y: 4 },
      { x: 13, y: 14 },
    ]);
  });

  it('moves text', () => {
    expect(translateAnnotation(text(), -20, 0)).toMatchObject({ x: 0, y: 40 });
  });
});

describe('isDegenerate', () => {
  it('rejects a click-sized box', () => {
    expect(isDegenerate(box({ width: 1, height: 1 }))).toBe(true);
    expect(isDegenerate(box())).toBe(false);
  });

  it('rejects a zero-length arrow', () => {
    expect(isDegenerate(arrow({ x2: 0, y2: 0 }))).toBe(true);
    expect(isDegenerate(arrow())).toBe(false);
  });

  it('rejects a single-point stroke', () => {
    expect(isDegenerate(freehand([{ x: 0, y: 0 }]))).toBe(true);
    expect(
      isDegenerate(
        freehand([
          { x: 0, y: 0 },
          { x: 5, y: 5 },
        ]),
      ),
    ).toBe(false);
  });

  it('always keeps text, which is empty until typed', () => {
    expect(isDegenerate(text({ text: '' }))).toBe(false);
  });

  it('measures a negative-size box by magnitude', () => {
    expect(isDegenerate(box({ width: -100, height: -50 }))).toBe(false);
  });
});

describe('pointInImageSpace', () => {
  const rect = { left: 10, top: 20, width: 400, height: 200 };

  it('maps screen pixels into image pixels', () => {
    expect(pointInImageSpace(210, 120, rect, 800, 400)).toEqual({
      x: 400,
      y: 200,
    });
  });

  it('rounds away float dust from the scale division', () => {
    const point = pointInImageSpace(120, 70, rect, 733, 367)!;
    expect(Number.isFinite(point.x)).toBe(true);
    // Two decimals at most.
    expect(point.x).toBe(Math.round(point.x * 100) / 100);
  });

  it('returns null for a collapsed surface', () => {
    expect(pointInImageSpace(0, 0, { ...rect, width: 0 }, 100, 100)).toBeNull();
  });
});

describe('normalizeAnnotation', () => {
  it('normalises a box in place', () => {
    const normalized = normalizeAnnotation(box({ width: -50, height: -20 })) as BoxAnnotation;
    expect(normalized.width).toBe(50);
    expect(normalized.x).toBe(-40);
  });

  it('leaves non-box shapes untouched', () => {
    const item: Annotation = arrow();
    expect(normalizeAnnotation(item)).toBe(item);
  });
});
