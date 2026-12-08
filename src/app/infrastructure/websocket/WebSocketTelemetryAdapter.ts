import type { TelemetryListener, TelemetryPort } from '@core/ports';
import { parseServerMessage } from './messages';

const RECONNECT_BASE_MS = 1000;
const RECONNECT_MAX_MS = 30_000;

/**
 * Native-WebSocket implementation of `TelemetryPort` with exponential backoff.
 *
 * The React tree consumes telemetry through `useTelemetry`, which is backed by
 * `react-use-websocket` for component-scoped subscriptions. This adapter exists
 * for the store-level subscription that must outlive any single component
 * (status bar, notifications, cache invalidation).
 */
export class WebSocketTelemetryAdapter implements TelemetryPort {
  private socket: WebSocket | null = null;
  private readonly listeners = new Set<TelemetryListener>();
  private reconnectAttempt = 0;
  private reconnectTimer: ReturnType<typeof setTimeout> | null = null;
  private isClosing = false;

  constructor(private readonly url: string) {}

  get isConnected(): boolean {
    return this.socket?.readyState === WebSocket.OPEN;
  }

  subscribe(listener: TelemetryListener): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  connect(): void {
    if (this.socket && this.socket.readyState !== WebSocket.CLOSED) return;

    this.isClosing = false;
    const socket = new WebSocket(this.resolveUrl());
    this.socket = socket;

    socket.onopen = () => {
      this.reconnectAttempt = 0;
    };

    socket.onmessage = (event: MessageEvent<string>) => {
      const telemetryEvent = parseServerMessage(event.data);
      if (telemetryEvent) {
        for (const listener of this.listeners) listener(telemetryEvent);
      }
    };

    socket.onclose = () => {
      if (!this.isClosing) this.scheduleReconnect();
    };

    socket.onerror = () => {
      socket.close();
    };
  }

  disconnect(): void {
    this.isClosing = true;

    if (this.reconnectTimer !== null) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }

    this.socket?.close();
    this.socket = null;
    this.listeners.clear();
  }

  private scheduleReconnect(): void {
    const delay = Math.min(RECONNECT_MAX_MS, RECONNECT_BASE_MS * 2 ** this.reconnectAttempt);
    this.reconnectAttempt += 1;

    this.reconnectTimer = setTimeout(() => {
      this.reconnectTimer = null;
      this.connect();
    }, delay);
  }

  /** Relative `/ws` paths are resolved against the current origin. */
  private resolveUrl(): string {
    if (/^wss?:\/\//.test(this.url)) return this.url;

    const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    return `${protocol}//${window.location.host}${this.url.startsWith('/') ? '' : '/'}${this.url}`;
  }
}
