import { beforeEach, describe, expect, it } from 'vitest';
import { loadPropertyDetailWidth, savePropertyDetailWidth } from './propertyDetailWidth';

const KEY = 'edvformal:properties:detail-width';

describe('propertyDetailWidth', () => {
  beforeEach(() => {
    window.localStorage.clear();
  });

  it('reports never-dragged when nothing is stored', () => {
    expect(loadPropertyDetailWidth()).toBeNull();
  });

  it('round-trips a dragged width, to whole pixels', () => {
    savePropertyDetailWidth(412.6);
    expect(loadPropertyDetailWidth()).toBe(413);
  });

  it('treats a stored value that is not a usable width as never-dragged', () => {
    for (const stored of ['"420"', '0', '-10', 'null', '{}', 'not json']) {
      window.localStorage.setItem(KEY, stored);
      expect(loadPropertyDetailWidth()).toBeNull();
    }
  });
});
