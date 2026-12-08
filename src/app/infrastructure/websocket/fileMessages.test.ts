import { describe, expect, it } from 'vitest';
import { toWatchEvent } from './fileMessages';

describe('toWatchEvent', () => {
  it('translates a ready frame', () => {
    expect(toWatchEvent('{"type":"ready","path":"run","seq":0,"degraded":false}')).toEqual({
      type: 'ready',
      path: 'run',
      degraded: false,
    });
  });

  it('surfaces the polling fallback', () => {
    const event = toWatchEvent('{"type":"ready","path":"","seq":0,"degraded":true}');
    expect(event).toMatchObject({ type: 'ready', degraded: true });
  });

  it('translates changes, mapping snake_case to the domain shape', () => {
    const event = toWatchEvent(
      '{"type":"changes","seq":7,"changes":[{"kind":"created","path":"run/x.log","is_directory":false}]}',
    );

    expect(event).toEqual({
      type: 'changes',
      seq: 7,
      changes: [{ kind: 'created', path: 'run/x.log', isDirectory: false }],
    });
  });

  it('drops malformed changes but keeps the good ones', () => {
    const event = toWatchEvent(
      '{"type":"changes","seq":1,"changes":[{"kind":"nope","path":"a"},{"kind":"deleted","path":"b","is_directory":true}]}',
    );

    expect(event).toEqual({
      type: 'changes',
      seq: 1,
      changes: [{ kind: 'deleted', path: 'b', isDirectory: true }],
    });
  });

  it('translates a resync request', () => {
    expect(toWatchEvent('{"type":"resync_required","seq":42,"reason":"overflow"}')).toEqual({
      type: 'resync',
      seq: 42,
      reason: 'overflow',
    });
  });

  it('translates an error frame', () => {
    expect(toWatchEvent('{"type":"error","code":"path_traversal","message":"nope"}')).toEqual({
      type: 'error',
      code: 'path_traversal',
      message: 'nope',
    });
  });

  it('ignores keepalives, unknown kinds and malformed payloads', () => {
    // A newer server must never be able to crash an older UI.
    expect(toWatchEvent('{"type":"pong"}')).toBeNull();
    expect(toWatchEvent('{"type":"something_new","data":1}')).toBeNull();
    expect(toWatchEvent('not json')).toBeNull();
    expect(toWatchEvent('[]')).toBeNull();
  });
});
