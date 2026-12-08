/**
 * A minimal Language Server Protocol client over the backend's WebSocket
 * bridge (`WS /api/v1/projects/:id/lsp`).
 *
 * Deliberately *not* `monaco-languageclient`: that package replaces
 * `monaco-editor` with `@codingame/monaco-vscode-editor-api` and pulls the
 * whole VSCode service layer in with it — a rewrite of this app's editor
 * stack to gain two features. Only `textDocument/definition` and
 * `textDocument/references` are wanted here, and both are plain JSON-RPC
 * round trips whose results map directly onto Monaco's own provider
 * interfaces, so the full client buys nothing this file doesn't already do.
 *
 * Framing is the server's job: the bridge adds and strips the
 * `Content-Length` headers LSP requires over stdio, so what crosses this
 * socket is bare JSON-RPC text — see `app/services/lsp.py`.
 */

/** JSON-RPC request ids are per-connection, so a plain counter suffices. */
let nextRequestId = 1;

interface PendingRequest {
  readonly resolve: (result: unknown) => void;
  readonly reject: (error: Error) => void;
  readonly timer: ReturnType<typeof setTimeout>;
}

/**
 * How long a single request may stay unanswered.
 *
 * Generous on purpose: the *first* request after a connection races the
 * server's initial index of the whole design, which on a large project is
 * seconds of work, not milliseconds. Too tight a bound here reads to the
 * user as "go to definition silently does nothing" on exactly the projects
 * where it matters most.
 */
const REQUEST_TIMEOUT_MS = 30_000;

export interface LspPosition {
  readonly line: number;
  readonly character: number;
}

export interface LspRange {
  readonly start: LspPosition;
  readonly end: LspPosition;
}

export interface LspLocation {
  readonly uri: string;
  readonly range: LspRange;
}

/** A `LocationLink`, which some servers return in place of `Location`. */
interface LspLocationLink {
  readonly targetUri: string;
  readonly targetRange: LspRange;
  readonly targetSelectionRange?: LspRange;
}

type DefinitionResult = LspLocation | LspLocation[] | LspLocationLink[] | null;

/** Normalises every shape a definition/references reply can take into one list. */
export function toLocations(result: unknown): LspLocation[] {
  if (!result) return [];
  const list = Array.isArray(result) ? result : [result as LspLocation];
  const locations: LspLocation[] = [];
  for (const entry of list) {
    const link = entry as LspLocationLink;
    if (typeof link?.targetUri === 'string') {
      locations.push({
        uri: link.targetUri,
        range: link.targetSelectionRange ?? link.targetRange,
      });
      continue;
    }
    const location = entry as LspLocation;
    if (typeof location?.uri === 'string' && location.range) locations.push(location);
  }
  return locations;
}

export class LspClient {
  private socket: WebSocket | null = null;
  private readonly pending = new Map<number, PendingRequest>();
  /** Resolves once `initialize` has been answered; every request awaits it. */
  private ready: Promise<void> | null = null;
  /** Documents already sent via `didOpen`, so re-opening sends `didChange`. */
  private readonly openDocuments = new Map<string, number>();
  private disposed = false;

  constructor(
    private readonly url: string,
    private readonly rootUri: string,
  ) {}

  /**
   * Connect and complete the LSP handshake, at most once.
   *
   * Callers don't sequence this themselves — every `request` awaits it — so
   * a burst of provider calls on a cold client produces one connection, not
   * one per call.
   */
  start(): Promise<void> {
    if (this.ready) return this.ready;

    this.ready = new Promise<void>((resolve, reject) => {
      let socket: WebSocket;
      try {
        socket = new WebSocket(this.url);
      } catch (error) {
        reject(error instanceof Error ? error : new Error(String(error)));
        return;
      }
      this.socket = socket;

      socket.onmessage = (event: MessageEvent<string>) => this.handleMessage(event.data);

      socket.onerror = () => reject(new Error('Language server connection failed.'));

      socket.onclose = (event) => {
        // 4503 is the bridge's own "binary not installed" close code; every
        // other code is an ordinary disconnect. Either way the in-flight
        // requests will never be answered, so fail them rather than letting
        // them sit until their timeouts.
        this.failAllPending(
          new Error(
            event.code === 4503
              ? 'SystemVerilog language server is not installed.'
              : 'Language server disconnected.',
          ),
        );
        this.socket = null;
        this.ready = null;
        this.openDocuments.clear();
      };

      socket.onopen = () => {
        this.request('initialize', {
          processId: null,
          rootUri: this.rootUri,
          workspaceFolders: [{ uri: this.rootUri, name: 'project' }],
          capabilities: {
            textDocument: {
              definition: { dynamicRegistration: false, linkSupport: true },
              references: { dynamicRegistration: false },
              synchronization: { dynamicRegistration: false },
            },
          },
        })
          .then(() => {
            this.notify('initialized', {});
            resolve();
          })
          .catch(reject);
      };
    });

    // A failed handshake must not be cached as the permanent answer, or the
    // feature stays dead for the session after one transient failure.
    this.ready.catch(() => {
      this.ready = null;
    });
    return this.ready;
  }

  private handleMessage(raw: string): void {
    let parsed: unknown;
    try {
      parsed = JSON.parse(raw);
    } catch {
      return;
    }
    const message = parsed as {
      id?: number;
      result?: unknown;
      error?: { message?: string };
    };
    // Server-initiated requests and notifications (diagnostics, progress)
    // carry no id this client is waiting on; nothing here consumes them.
    if (typeof message.id !== 'number') return;

    const pending = this.pending.get(message.id);
    if (!pending) return;
    this.pending.delete(message.id);
    clearTimeout(pending.timer);

    if (message.error) pending.reject(new Error(message.error.message ?? 'Language server error.'));
    else pending.resolve(message.result);
  }

  private failAllPending(error: Error): void {
    for (const [, pending] of this.pending) {
      clearTimeout(pending.timer);
      pending.reject(error);
    }
    this.pending.clear();
  }

  private send(payload: unknown): void {
    if (this.socket?.readyState !== WebSocket.OPEN) throw new Error('Language server not connected.');
    this.socket.send(JSON.stringify(payload));
  }

  private notify(method: string, params: unknown): void {
    this.send({ jsonrpc: '2.0', method, params });
  }

  private request(method: string, params: unknown): Promise<unknown> {
    const id = nextRequestId++;
    return new Promise<unknown>((resolve, reject) => {
      const timer = setTimeout(() => {
        this.pending.delete(id);
        reject(new Error(`Language server did not answer '${method}' in time.`));
      }, REQUEST_TIMEOUT_MS);

      this.pending.set(id, { resolve, reject, timer });
      try {
        this.send({ jsonrpc: '2.0', id, method, params });
      } catch (error) {
        this.pending.delete(id);
        clearTimeout(timer);
        reject(error instanceof Error ? error : new Error(String(error)));
      }
    });
  }

  /**
   * Mirror a document's current text to the server.
   *
   * The server answers positional queries against *its* copy, so an unsynced
   * buffer doesn't merely degrade the result — it silently resolves the wrong
   * symbol once the user's edits have shifted any line above the cursor.
   */
  syncDocument(uri: string, text: string): void {
    const version = (this.openDocuments.get(uri) ?? 0) + 1;
    const isOpen = this.openDocuments.has(uri);
    this.openDocuments.set(uri, version);

    if (isOpen) {
      this.notify('textDocument/didChange', {
        textDocument: { uri, version },
        // Full-document sync: correct under every server's capabilities, and
        // these files are small enough that incremental diffing would be
        // complexity without a measurable benefit.
        contentChanges: [{ text }],
      });
      return;
    }
    this.notify('textDocument/didOpen', {
      textDocument: { uri, languageId: 'systemverilog', version, text },
    });
  }

  async definition(uri: string, position: LspPosition): Promise<LspLocation[]> {
    await this.start();
    const result = (await this.request('textDocument/definition', {
      textDocument: { uri },
      position,
    })) as DefinitionResult;
    return toLocations(result);
  }

  async references(uri: string, position: LspPosition, includeDeclaration = true): Promise<LspLocation[]> {
    await this.start();
    const result = await this.request('textDocument/references', {
      textDocument: { uri },
      position,
      context: { includeDeclaration },
    });
    return toLocations(result);
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.failAllPending(new Error('Language server client disposed.'));
    this.socket?.close();
    this.socket = null;
    this.ready = null;
    this.openDocuments.clear();
  }
}
