import type { WorkspaceWatchEvent } from '@core/domain/models';
import type { WorkspaceWatchListener } from '@core/ports';
import { toWatchEvent } from './fileMessages';

const RECONNECT_BASE_MS = 1000;
const RECONNECT_MAX_MS = 30_000;

/**
 * One watch socket for one project subtree.
 *
 * A dropped connection means missed deltas, so every successful reconnect emits a
 * `resync` before anything else: the tree refetches rather than resuming a delta
 * stream with an unknown gap in it.
 */
export class WorkspaceFilesSocket {
  private socket: WebSocket | null = null;
  private reconnectAttempt = 0;
  private reconnectTimer: ReturnType<typeof setTimeout> | null = null;
  private isClosing = false;
  private hasConnectedBefore = false;

  constructor(
    private readonly url: string,
    private readonly listener: WorkspaceWatchListener,
  ) {}

  connect(): void {
    if (this.socket && this.socket.readyState !== WebSocket.CLOSED) return;
    this.isClosing = false;

    const socket = new WebSocket(this.url);
    this.socket = socket;

    socket.onopen = () => {
      this.reconnectAttempt = 0;
      if (this.hasConnectedBefore) {
        // Deltas were missed while disconnected; the caller must refetch.
        this.emit({ type: 'resync', seq: 0, reason: 'reconnected' });
      }
      this.hasConnectedBefore = true;
    };

    socket.onmessage = (event: MessageEvent<string>) => {
      const watchEvent = toWatchEvent(event.data);
      if (watchEvent) this.emit(watchEvent);
    };

    socket.onclose = (event: CloseEvent) => {
      if (this.isClosing) return;
      // A clean 1000/1001 is an ordinary server-initiated close; anything
      // else (most commonly 1006, "abnormal closure") means the connection
      // just vanished — a lost ping/pong over a lossy hop (a VM's NAT'd LAN
      // IP, in particular) is the usual cause, not a bug in either side.
      // Logged here because the browser's own "connection interrupted"
      // message never says which of those happened.
      if (!event.wasClean) {
        console.warn(
          `[WorkspaceFilesSocket] closed abnormally (code ${event.code}${event.reason ? `, ${event.reason}` : ''}) — reconnecting`,
        );
      }
      this.emit({ type: 'closed' });
      this.scheduleReconnect();
    };

    socket.onerror = () => socket.close();
  }

  close(): void {
    this.isClosing = true;

    if (this.reconnectTimer !== null) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }

    // Drop the handlers before closing so a queued frame cannot reach a listener
    // whose component has already unmounted.
    if (this.socket) {
      this.socket.onopen = null;
      this.socket.onmessage = null;
      this.socket.onclose = null;
      this.socket.onerror = null;
      this.socket.close();
      this.socket = null;
    }
  }

  private emit(event: WorkspaceWatchEvent): void {
    this.listener(event);
  }

  private scheduleReconnect(): void {
    const delay = Math.min(RECONNECT_MAX_MS, RECONNECT_BASE_MS * 2 ** this.reconnectAttempt);
    this.reconnectAttempt += 1;

    this.reconnectTimer = setTimeout(() => {
      this.reconnectTimer = null;
      this.connect();
    }, delay);
  }
}

/**
 * Resolve a socket URL from an API base.
 *
 * The watch endpoint lives under the same prefix as the REST API, so it is derived
 * from the same setting rather than configured separately — in dev that means it
 * travels through the same Vite proxy, and in production the same origin.
 * Accepts `http(s)://host/api/v1`, `ws(s)://host`, or a relative `/api/v1`.
 */
export function resolveWebSocketUrl(apiBaseUrl: string, path: string, query: URLSearchParams): string {
  const search = query.toString();
  const suffix = `${path}${search ? `?${search}` : ''}`;
  const base = apiBaseUrl.replace(/\/+$/, '');

  if (/^wss?:\/\//.test(base)) return `${base}${suffix}`;
  if (/^https?:\/\//.test(base)) return `${base.replace(/^http/, 'ws')}${suffix}`;

  const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
  const prefix = base.startsWith('/') ? base : `/${base}`;
  return `${protocol}//${window.location.host}${prefix}${suffix}`;
}
