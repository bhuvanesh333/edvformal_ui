import { describe, expect, it } from 'vitest';
import { clampWidth, computeMaxWidth, MAX_WIDTH, MIN_WIDTH } from './assistantPanelSizing';

const setViewportWidth = (width: number) => {
  Object.defineProperty(window, 'innerWidth', { configurable: true, value: width });
};

describe('computeMaxWidth', () => {
  it('leaves a minimum-width screen clear on a narrow viewport', () => {
    // 900 - 360 reserved screen minimum = 540
    setViewportWidth(900);
    expect(computeMaxWidth()).toBe(540);
  });

  it('never exceeds the 720px hard ceiling even on a very wide viewport', () => {
    setViewportWidth(4000);
    expect(computeMaxWidth()).toBe(MAX_WIDTH);
  });

  it('never drops below the 280px minimum even on a tiny viewport', () => {
    setViewportWidth(400);
    expect(computeMaxWidth()).toBe(MIN_WIDTH);
  });
});

describe('clampWidth', () => {
  it('leaves a width that already fits under the cap alone', () => {
    expect(clampWidth(500, 540)).toBe(500);
  });

  it('caps a width that exceeds the current maximum', () => {
    expect(clampWidth(700, 540)).toBe(540);
  });

  it('holds the minimum against a maximum below it', () => {
    expect(clampWidth(200, 540)).toBe(MIN_WIDTH);
  });

  it('restores the chosen width once the cap rises again', () => {
    // The regression this shape exists for: narrowing the window used to
    // overwrite the chosen width, so widening it back left the panel stuck
    // at the clamped size. Clamping only at render, the choice survives.
    const chosen = 700;
    expect(clampWidth(chosen, 400)).toBe(400);
    expect(clampWidth(chosen, MAX_WIDTH)).toBe(chosen);
  });
});
