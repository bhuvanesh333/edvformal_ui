import { beforeEach, describe, expect, it } from 'vitest';
import { PreferencesStorage } from './PreferencesStorage';

describe('PreferencesStorage', () => {
  beforeEach(() => {
    window.localStorage.clear();
  });

  it('returns the fallback outright when nothing has been stored yet', () => {
    const storage = new PreferencesStorage('test');
    expect(storage.read('key', { a: 1, b: 2 })).toEqual({ a: 1, b: 2 });
  });

  it("fills in a field missing from an older stored object — the bug behind 'Admin page failed to render' after adding a new persisted field", () => {
    const storage = new PreferencesStorage('test');
    // Written by an earlier version of the app, before `b` existed.
    window.localStorage.setItem('edvformal:test:key', JSON.stringify({ a: 'stored' }));

    expect(storage.read('key', { a: 'default', b: 'default' })).toEqual({
      a: 'stored',
      b: 'default',
    });
  });

  it('lets a stored value win over the fallback for any field both share', () => {
    const storage = new PreferencesStorage('test');
    window.localStorage.setItem('edvformal:test:key', JSON.stringify({ a: 'stored' }));

    expect(storage.read('key', { a: 'default' })).toEqual({ a: 'stored' });
  });

  it('does not merge when the fallback is a primitive or array — the whole value IS the preference', () => {
    const storage = new PreferencesStorage('test');
    window.localStorage.setItem('edvformal:test:renderer', JSON.stringify('canvas'));
    window.localStorage.setItem('edvformal:test:list', JSON.stringify(['x']));

    expect(storage.read('renderer', 'auto')).toBe('canvas');
    expect(storage.read('list', ['a', 'b'])).toEqual(['x']);
  });

  it('falls back on malformed JSON instead of throwing', () => {
    const storage = new PreferencesStorage('test');
    window.localStorage.setItem('edvformal:test:key', '{not json');

    expect(storage.read('key', { a: 1 })).toEqual({ a: 1 });
  });
});
