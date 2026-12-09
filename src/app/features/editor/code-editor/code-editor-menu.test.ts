import '@angular/compiler';
import { describe, expect, it } from 'vitest';
import { CONTEXT_MENU_ITEMS } from './code-editor.component';

describe('editor context menu items', () => {
  it('matches the React menu keys and order', () => {
    const keys = CONTEXT_MENU_ITEMS.map((i) => ('key' in i ? i.key : '-'));
    expect(keys).toEqual([
      'undo',
      'redo',
      '-',
      'cut',
      'copy',
      'paste',
      '-',
      'goToLine',
      'find',
      'replace',
      '-',
      'toggleLineComment',
      'toggleBlockComment',
      '-',
      'resetZoom',
    ]);
  });
});
