import { afterEach, describe, expect, it } from 'vitest';
import { clampHeight, computeMaxHeight, MIN_HEIGHT } from './runLogPanelSizing';

const setChromeHeights = (titleBar: number, toolbar: number, statusBar: number) => {
  const style = document.documentElement.style;
  style.setProperty('--edv-title-bar-height', `${titleBar}px`);
  style.setProperty('--edv-toolbar-height', `${toolbar}px`);
  style.setProperty('--edv-status-bar-height', `${statusBar}px`);
};

const setViewportHeight = (height: number) => {
  Object.defineProperty(window, 'innerHeight', { configurable: true, value: height });
};

afterEach(() => {
  document.documentElement.style.removeProperty('--edv-title-bar-height');
  document.documentElement.style.removeProperty('--edv-toolbar-height');
  document.documentElement.style.removeProperty('--edv-status-bar-height');
});

describe('computeMaxHeight', () => {
  it('leaves the title bar, toolbar, status bar, and a workspace minimum clear on a short viewport', () => {
    setChromeHeights(34, 44, 28);
    setViewportHeight(720);

    // 720 - (34 + 44 + 28 + 160 reserved workspace minimum) = 454 — well
    // under the old hardcoded MAX_HEIGHT of 640, which is exactly the case
    // that used to push the status bar off-screen.
    expect(computeMaxHeight()).toBe(454);
  });

  it('never exceeds the 640px hard ceiling even on a very tall viewport', () => {
    setChromeHeights(34, 44, 28);
    setViewportHeight(4000);

    expect(computeMaxHeight()).toBe(640);
  });

  it('never drops below the 120px minimum even on a tiny viewport', () => {
    setChromeHeights(34, 44, 28);
    setViewportHeight(100);

    expect(computeMaxHeight()).toBe(120);
  });

  it('falls back to sane defaults when the CSS custom properties are unavailable', () => {
    setViewportHeight(720);
    // No setChromeHeights() call — properties are unset, `cssNumber` should
    // fall back to its own defaults (34/44/28) rather than treating an empty
    // string as 0 and over-estimating the available space.
    expect(computeMaxHeight()).toBe(454);
  });
});

describe('clampHeight', () => {
  it('leaves a height that already fits under the cap alone', () => {
    expect(clampHeight(300, 454)).toBe(300);
  });

  it('caps a height that exceeds the current maximum', () => {
    expect(clampHeight(600, 454)).toBe(454);
  });

  it('holds the minimum against a maximum below it', () => {
    expect(clampHeight(40, 454)).toBe(MIN_HEIGHT);
  });

  it('restores the chosen height once the cap rises again', () => {
    // Same regression as the assistant panel's `clampWidth`: shortening the
    // window used to overwrite the chosen height, leaving the panel stuck at
    // the clamped size after the window grew back.
    const chosen = 600;
    expect(clampHeight(chosen, 200)).toBe(200);
    expect(clampHeight(chosen, 640)).toBe(chosen);
  });
});
