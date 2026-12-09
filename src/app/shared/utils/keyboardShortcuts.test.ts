import { expect, it } from 'vitest';
import { isTextEntryTarget } from './keyboardShortcuts';
it('guards text controls and nested Monaco targets without blocking normal buttons', () => {
  for (const tag of ['input', 'textarea', 'select'])
    expect(isTextEntryTarget(document.createElement(tag))).toBe(true);
  const editor = document.createElement('div');
  editor.className = 'monaco-editor';
  const child = document.createElement('span');
  editor.append(child);
  expect(isTextEntryTarget(child)).toBe(true);
  expect(isTextEntryTarget(document.createElement('button'))).toBe(false);
  expect(isTextEntryTarget(null)).toBe(false);
});
