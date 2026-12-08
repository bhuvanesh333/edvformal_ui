import { describe, expect, it } from 'vitest';
import {
  clampWidth,
  computeMaxWidth,
  DEFAULT_WIDTH,
  defaultWidthFor,
  EXTRACTION_DEFAULT_WIDTH,
  MAX_WIDTH,
  MIN_WIDTH,
} from './propertyDetailSizing';

const setViewportWidth = (width: number) => {
  Object.defineProperty(window, 'innerWidth', { configurable: true, value: width });
};

describe('computeMaxWidth', () => {
  it('leaves the properties table its minimum width on a narrow viewport', () => {
    // 1100 - 560 reserved for the table (and the nav rail) = 540
    setViewportWidth(1100);
    expect(computeMaxWidth()).toBe(540);
  });

  it('never exceeds the hard ceiling even on a very wide viewport', () => {
    setViewportWidth(4000);
    expect(computeMaxWidth()).toBe(MAX_WIDTH);
  });

  it('never drops below the minimum even on a tiny viewport', () => {
    setViewportWidth(600);
    expect(computeMaxWidth()).toBe(MIN_WIDTH);
  });
});

describe('clampWidth', () => {
  it('holds a drag inside the min and the viewport-derived max', () => {
    setViewportWidth(1100);
    expect(clampWidth(120)).toBe(MIN_WIDTH);
    expect(clampWidth(9000)).toBe(540);
    expect(clampWidth(400)).toBe(400);
  });
});

describe('defaultWidthFor', () => {
  it('starts extraction mode wider — its detail table has two value columns', () => {
    expect(defaultWidthFor('extraction')).toBe(EXTRACTION_DEFAULT_WIDTH);
  });

  it('starts every other mode at the width the panel had before it was resizable', () => {
    expect(defaultWidthFor(undefined)).toBe(DEFAULT_WIDTH);
    expect(defaultWidthFor('check')).toBe(DEFAULT_WIDTH);
    expect(defaultWidthFor('extract_only')).toBe(DEFAULT_WIDTH);
  });
});
