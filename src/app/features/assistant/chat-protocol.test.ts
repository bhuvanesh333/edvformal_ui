import { describe, expect, it } from 'vitest';
import { parseFrame } from './chat-protocol';
describe('assistant event stream frames', () => {
  it('does not confuse event names mentioned in token text with an event header', () => {
    expect(parseFrame('event: token\ndata: {"token":"event: error is just text"}')).toEqual({
      event: 'token',
      data: { token: 'event: error is just text' },
    });
  });
  it('accepts CRLF and multiline data fields', () => {
    expect(parseFrame('event: session\r\ndata: {\r\ndata: "session_id": "thread-1"\r\ndata: }')).toEqual({
      event: 'session',
      data: { session_id: 'thread-1' },
    });
  });
  it('ignores a malformed payload without throwing', () => {
    expect(parseFrame('event: token\ndata: invalid')).toEqual({
      event: 'token',
      data: {},
    });
  });
});
