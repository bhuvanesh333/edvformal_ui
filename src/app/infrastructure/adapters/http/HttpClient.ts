import { domainError, err, ok, type DomainError, type Result } from '@core/result/Result';

/**
 * Thin `fetch` wrapper that converts transport and HTTP failures into `Result`
 * instead of throwing, so adapters never need try/catch.
 */
export class HttpClient {
  constructor(private readonly baseUrl: string) {}

  get<T>(path: string, init?: RequestInit): Promise<Result<T>> {
    return this.request<T>(path, { ...init, method: 'GET' });
  }

  post<T>(path: string, body?: unknown, init?: RequestInit): Promise<Result<T>> {
    return this.request<T>(path, {
      ...init,
      method: 'POST',
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });
  }

  put<T>(path: string, body?: unknown, init?: RequestInit): Promise<Result<T>> {
    return this.request<T>(path, {
      ...init,
      method: 'PUT',
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });
  }

  delete<T>(path: string, init?: RequestInit): Promise<Result<T>> {
    return this.request<T>(path, { ...init, method: 'DELETE' });
  }

  /** POST a `multipart/form-data` body — file uploads only. No JSON header: the
   * browser sets `Content-Type` itself, boundary included. */
  async postForm<T>(path: string, form: FormData): Promise<Result<T>> {
    try {
      const response = await fetch(this.url(path), {
        method: 'POST',
        body: form,
        headers: { Accept: 'application/json' },
      });

      if (!response.ok) return err(await this.toHttpError(response));
      return ok((await response.json()) as T);
    } catch (cause) {
      return err(this.toTransportError(cause));
    }
  }

  /** Fetch a text payload (used for raw `.sby` and source files). */
  async getText(path: string): Promise<Result<string>> {
    try {
      const response = await fetch(this.url(path), {
        headers: { Accept: 'text/plain' },
      });
      if (!response.ok) return err(await this.toHttpError(response));
      return ok(await response.text());
    } catch (cause) {
      return err(this.toTransportError(cause));
    }
  }

  /**
   * Reads a newline-delimited JSON response, handing each object to `onEvent`
   * as it arrives.
   *
   * Streaming needs its own method rather than a flag on `request`: that one
   * awaits `response.json()`, which by definition cannot return until the
   * server has finished — exactly what an endpoint like search is trying to
   * avoid. A partial line left in the buffer between chunks is normal (a
   * chunk boundary can fall mid-object), so only whole lines are parsed, with
   * the remainder carried forward.
   */
  async streamNdjson(
    path: string,
    onEvent: (event: unknown) => void,
    signal?: AbortSignal,
  ): Promise<Result<void>> {
    try {
      const response = await fetch(this.url(path), {
        headers: { Accept: 'application/x-ndjson' },
        signal,
      });
      if (!response.ok) return err(await this.toHttpError(response));
      if (!response.body) return err(domainError('TRANSPORT_FAILED', 'Response carried no body'));

      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      let buffer = '';

      const emit = (line: string): void => {
        const trimmed = line.trim();
        if (!trimmed) return;
        try {
          onEvent(JSON.parse(trimmed));
        } catch {
          // One malformed line is not worth discarding a whole stream of
          // good ones; the terminal event still follows.
        }
      };

      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        let newline = buffer.indexOf('\n');
        while (newline !== -1) {
          emit(buffer.slice(0, newline));
          buffer = buffer.slice(newline + 1);
          newline = buffer.indexOf('\n');
        }
      }
      // A final line with no trailing newline is still a complete object.
      emit(buffer);
      return ok(undefined);
    } catch (cause) {
      return err(this.toTransportError(cause));
    }
  }

  private async request<T>(path: string, init: RequestInit): Promise<Result<T>> {
    try {
      const response = await fetch(this.url(path), {
        ...init,
        headers: {
          'Content-Type': 'application/json',
          Accept: 'application/json',
          ...init.headers,
        },
      });

      if (!response.ok) return err(await this.toHttpError(response));
      if (response.status === 204) return ok(undefined as T);

      return ok((await response.json()) as T);
    } catch (cause) {
      return err(this.toTransportError(cause));
    }
  }

  private url(path: string): string {
    const base = this.baseUrl.replace(/\/+$/, '');
    return `${base}/${path.replace(/^\/+/, '')}`;
  }

  private async toHttpError(response: Response): Promise<DomainError> {
    const raw = await response.text().catch(() => '');
    const message = this.extractServerMessage(raw) ?? (raw || `${response.status} ${response.statusText}`);

    if (response.status === 404) return domainError('NOT_FOUND', message);
    if (response.status === 409) return domainError('CONFLICT', message);
    if (response.status === 422 || response.status === 400) {
      return domainError('VALIDATION_FAILED', message);
    }
    return domainError('TRANSPORT_FAILED', message);
  }

  /**
   * edvformal_server's error envelope is `{ error: { code, message }, request_id }`
   * (see its README). Without this, every HTTP error's message was the *raw JSON
   * body* — a duplicate-workspace-name conflict showed the user
   * `{"error":{"code":"conflict","message":"..."}}` instead of the sentence
   * inside it. Falls back to `null` for a body that isn't this shape (a proxy's
   * plain-text error page, for example), so the caller's raw-text fallback applies.
   */
  private extractServerMessage(raw: string): string | null {
    if (!raw) return null;
    try {
      const parsed: unknown = JSON.parse(raw);
      if (!parsed || typeof parsed !== 'object' || !('error' in parsed)) return null;

      const { error } = parsed;
      if (!error || typeof error !== 'object' || !('message' in error)) return null;

      const { message } = error;
      return typeof message === 'string' ? message : null;
    } catch {
      return null;
    }
  }

  private toTransportError(cause: unknown): DomainError {
    const message = cause instanceof Error ? cause.message : 'Network request failed';
    return domainError('TRANSPORT_FAILED', message, { cause });
  }
}
