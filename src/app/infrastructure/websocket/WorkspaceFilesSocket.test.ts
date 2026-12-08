import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { WorkspaceWatchEvent } from '@core/domain/models';
import { resolveWebSocketUrl, WorkspaceFilesSocket } from './WorkspaceFilesSocket';

/** Minimal WebSocket double: records instances and lets tests drive callbacks. */
class FakeWebSocket {
  static instances: FakeWebSocket[] = [];

  // The readyState constants the production code compares against.
  static readonly CONNECTING = 0;
  static readonly OPEN = 1;
  static readonly CLOSING = 2;
  static readonly CLOSED = 3;

  onopen: (() => void) | null = null;
  onmessage: ((event: MessageEvent<string>) => void) | null = null;
  onclose: ((event: CloseEvent) => void) | null = null;
  onerror: (() => void) | null = null;
  readyState = 0;
  closed = false;

  constructor(readonly url: string) {
    FakeWebSocket.instances.push(this);
  }

  open(): void {
    this.readyState = 1;
    this.onopen?.();
  }

  emit(data: string): void {
    this.onmessage?.({ data } as MessageEvent<string>);
  }

  /** @param wasClean Real browsers report `false` for a lost connection
   * (code 1006) — the default here, since that's the case production code
   * actually has to handle differently (it's what warrants a console log). */
  drop(wasClean = false): void {
    this.readyState = 3;
    this.onclose?.({
      code: wasClean ? 1000 : 1006,
      reason: '',
      wasClean,
    } as CloseEvent);
  }

  close(): void {
    this.closed = true;
    this.readyState = 3;
  }
}

const collect = () => {
  const events: WorkspaceWatchEvent[] = [];
  return {
    events,
    listener: (event: WorkspaceWatchEvent) => events.push(event),
  };
};

beforeEach(() => {
  FakeWebSocket.instances = [];
  vi.stubGlobal('WebSocket', FakeWebSocket);
  vi.useFakeTimers();
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('WorkspaceFilesSocket', () => {
  it('forwards translated server frames', () => {
    const { events, listener } = collect();
    new WorkspaceFilesSocket('ws://host/watch', listener).connect();

    const socket = FakeWebSocket.instances[0];
    socket.open();
    socket.emit('{"type":"ready","path":"","seq":0,"degraded":false}');
    socket.emit('{"type":"changes","seq":1,"changes":[{"kind":"created","path":"a.sv"}]}');

    expect(events.map((e) => e.type)).toEqual(['ready', 'changes']);
  });

  it('reports a drop and reconnects with backoff', () => {
    const { events, listener } = collect();
    new WorkspaceFilesSocket('ws://host/watch', listener).connect();

    FakeWebSocket.instances[0].open();
    FakeWebSocket.instances[0].drop();

    expect(events.at(-1)).toEqual({ type: 'closed' });
    expect(FakeWebSocket.instances).toHaveLength(1);

    vi.advanceTimersByTime(1000);
    expect(FakeWebSocket.instances).toHaveLength(2);
  });

  it('demands a resync after reconnecting, because deltas were missed', () => {
    const { events, listener } = collect();
    new WorkspaceFilesSocket('ws://host/watch', listener).connect();

    FakeWebSocket.instances[0].open();
    FakeWebSocket.instances[0].drop();
    vi.advanceTimersByTime(1000);
    FakeWebSocket.instances[1].open();

    expect(events.at(-1)).toMatchObject({
      type: 'resync',
      reason: 'reconnected',
    });
  });

  it('stops reconnecting and delivers nothing once closed', () => {
    const { events, listener } = collect();
    const socket = new WorkspaceFilesSocket('ws://host/watch', listener);
    socket.connect();

    const fake = FakeWebSocket.instances[0];
    fake.open();
    socket.close();
    fake.drop(); // a frame already in flight must not reach the listener

    vi.advanceTimersByTime(60_000);

    expect(fake.closed).toBe(true);
    expect(FakeWebSocket.instances).toHaveLength(1);
    expect(events).toHaveLength(0);
  });
});

describe('resolveWebSocketUrl', () => {
  const endpoint = '/projects/p1/files/watch';

  it('swaps http for ws on an absolute api base', () => {
    const url = resolveWebSocketUrl(
      'http://localhost:8000/api/v1',
      endpoint,
      new URLSearchParams({ path: 'run' }),
    );
    expect(url).toBe('ws://localhost:8000/api/v1/projects/p1/files/watch?path=run');
  });

  it('uses wss for an https api base', () => {
    const url = resolveWebSocketUrl('https://edv.example/api/v1', endpoint, new URLSearchParams());
    expect(url).toBe('wss://edv.example/api/v1/projects/p1/files/watch');
  });

  it('passes an absolute ws url through', () => {
    const url = resolveWebSocketUrl('ws://localhost:8000/api/v1', endpoint, new URLSearchParams());
    expect(url).toBe('ws://localhost:8000/api/v1/projects/p1/files/watch');
  });

  it('resolves a relative base against the current origin, so the dev proxy applies', () => {
    const url = resolveWebSocketUrl('/api/v1', endpoint, new URLSearchParams());
    expect(url).toBe(`ws://${window.location.host}/api/v1/projects/p1/files/watch`);
  });
});
