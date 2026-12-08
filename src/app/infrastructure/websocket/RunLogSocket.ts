import type { RunStatusListener } from '@core/ports';
import { toRunStatusFromFrame } from './runMessages';

const RECONNECT_BASE_MS = 1000;
const RECONNECT_MAX_MS = 30_000;

/**
 * One log/status socket for one project's run.
 *
 * Unlike the file watch, there are no deltas to miss on reconnect — the
 * server always sends the full status (including `logTail`) on every
 * change, and closes the socket itself once the run reaches a terminal
 * state. So this only needs to reconnect after an *abnormal* close (a
 * dropped connection mid-run); a clean close means the run is simply done.
 */
export class RunLogSocket {
  private socket: WebSocket | null = null;
  private reconnectAttempt = 0;
  private reconnectTimer: ReturnType<typeof setTimeout> | null = null;
  private isClosing = false;

  constructor(
    private readonly url: string,
    private readonly listener: RunStatusListener,
  ) {}

  connect(): void {
    if (this.socket && this.socket.readyState !== WebSocket.CLOSED) return;
    this.isClosing = false;

    const socket = new WebSocket(this.url);
    this.socket = socket;

    socket.onopen = () => {
      this.reconnectAttempt = 0;
    };

    socket.onmessage = (event: MessageEvent<string>) => {
      const status = toRunStatusFromFrame(event.data);
      if (status) this.listener(status);
    };

    socket.onclose = (event: CloseEvent) => {
      if (this.isClosing) return;
      if (!event.wasClean) {
        console.warn(
          `[RunLogSocket] closed abnormally (code ${event.code}${event.reason ? `, ${event.reason}` : ''}) — reconnecting`,
        );
        this.scheduleReconnect();
      }
    };

    socket.onerror = () => socket.close();
  }

  close(): void {
    this.isClosing = true;

    if (this.reconnectTimer !== null) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }

    if (this.socket) {
      this.socket.onopen = null;
      this.socket.onmessage = null;
      this.socket.onclose = null;
      this.socket.onerror = null;
      this.socket.close();
      this.socket = null;
    }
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
