/** Global navigation must not steal keys from text controls or Monaco. */
export function isTextEntryTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  return (
    ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName) ||
    target.isContentEditable ||
    target.getAttribute('contenteditable') === 'true' ||
    target.closest('.monaco-editor') !== null
  );
}
