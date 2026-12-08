import type {
  VcdComparisonRequest,
  VcdComparisonResult,
  VcdRangeRequest,
  VcdRangeResult,
  VcdSession,
  VcdSignal,
  VcdTransitionSearchRequest,
  VcdTransitionSearchResult,
} from '@core/domain/models/vcd';
import type { VcdEnginePort, VcdSource } from '@core/ports/VcdEnginePort';
import { vcdSourceName } from '@core/ports/VcdEnginePort';
import { domainError, err, ok, type Result } from '@core/result/Result';
import type { VcdWorkerRequest, VcdWorkerResponse } from './workerProtocol';

interface Pending {
  readonly resolve: (response: VcdWorkerResponse) => void;
  readonly reject: (message: string) => void;
  readonly onProgress?: (percent: number) => void;
}

/**
 * `VcdEnginePort` backed by a TypeScript parser in a Web Worker.
 *
 * The worker is created lazily on first use and reused for every session, so a
 * primary dump and a comparison reference share one thread and `compare` can
 * reach both indexes without transferring either.
 */
export class BrowserVcdEngine implements VcdEnginePort {
  private worker: Worker | null = null;
  private readonly pending = new Map<number, Pending>();
  private nextRequestId = 1;

  async open(source: VcdSource, onProgress?: (percent: number) => void): Promise<Result<VcdSession>> {
    const text = await readSource(source);
    if (!text.ok) return text;

    const response = await this.send(
      { kind: 'open', id: 0, text: text.value, name: vcdSourceName(source) },
      onProgress,
    );
    if (!response.ok) return response;

    if (response.value.kind !== 'opened') return err(unexpected(response.value.kind));
    return ok(response.value.session);
  }

  async hierarchy(sessionId: number): Promise<Result<readonly VcdSignal[]>> {
    const response = await this.send({ kind: 'hierarchy', id: 0, sessionId });
    if (!response.ok) return response;

    if (response.value.kind !== 'hierarchy') return err(unexpected(response.value.kind));
    return ok(response.value.signals);
  }

  async search(sessionId: number, query: string, limit = 200): Promise<Result<readonly VcdSignal[]>> {
    const response = await this.send({
      kind: 'search',
      id: 0,
      sessionId,
      query,
      limit,
    });
    if (!response.ok) return response;

    if (response.value.kind !== 'search') return err(unexpected(response.value.kind));
    return ok(response.value.signals);
  }

  async range(request: VcdRangeRequest): Promise<Result<VcdRangeResult>> {
    const response = await this.send({
      kind: 'range',
      id: 0,
      sessionId: request.sessionId,
      signalIds: request.signalIds,
      start: request.start,
      end: request.end,
      pixelWidth: request.pixelWidth,
    });
    if (!response.ok) return response;

    if (response.value.kind !== 'range') return err(unexpected(response.value.kind));
    return ok(response.value.result);
  }

  async trace(request: Omit<VcdRangeRequest, 'pixelWidth'>): Promise<Result<VcdRangeResult>> {
    const response = await this.send({
      kind: 'trace',
      id: 0,
      sessionId: request.sessionId,
      signalIds: request.signalIds,
      start: request.start,
      end: request.end,
    });
    if (!response.ok) return response;

    if (response.value.kind !== 'range') return err(unexpected(response.value.kind));
    return ok(response.value.result);
  }

  async valuesAt(
    sessionId: number,
    signalIds: readonly number[],
    time: string,
  ): Promise<Result<Readonly<Record<string, string>>>> {
    const response = await this.send({
      kind: 'valuesAt',
      id: 0,
      sessionId,
      signalIds,
      time,
    });
    if (!response.ok) return response;

    if (response.value.kind !== 'values') return err(unexpected(response.value.kind));
    return ok(response.value.values);
  }

  async findTransition(
    request: VcdTransitionSearchRequest,
  ): Promise<Result<VcdTransitionSearchResult | null>> {
    const response = await this.send({
      kind: 'findTransition',
      id: 0,
      sessionId: request.sessionId,
      signalIds: request.signalIds,
      from: request.from,
      direction: request.direction,
      mode: request.mode,
      ...(request.value === undefined ? {} : { value: request.value }),
    });
    if (!response.ok) return response;

    if (response.value.kind !== 'transition') return err(unexpected(response.value.kind));
    return ok(response.value.result);
  }

  async compare(request: VcdComparisonRequest): Promise<Result<VcdComparisonResult>> {
    const response = await this.send({
      kind: 'compare',
      id: 0,
      leftSessionId: request.leftSessionId,
      leftSignalId: request.leftSignalId,
      rightSessionId: request.rightSessionId,
      rightSignalId: request.rightSignalId,
      start: request.start,
      end: request.end,
      operation: request.operation,
      unknownPolicy: request.unknownPolicy,
      rightOffset: request.rightOffset,
      ...(request.mask === undefined ? {} : { mask: request.mask }),
    });
    if (!response.ok) return response;

    if (response.value.kind !== 'comparison') return err(unexpected(response.value.kind));
    return ok(response.value.result);
  }

  async close(sessionId: number): Promise<Result<void>> {
    const response = await this.send({ kind: 'close', id: 0, sessionId });
    if (!response.ok) return response;
    return ok(undefined);
  }

  /** Tears the worker down; the next call starts a fresh one. */
  dispose(): void {
    for (const pending of this.pending.values()) pending.reject('VCD engine was disposed.');
    this.pending.clear();

    this.worker?.terminate();
    this.worker = null;
  }

  private ensureWorker(): Worker {
    if (this.worker) return this.worker;

    const worker = new Worker(new URL('./vcd.worker', import.meta.url), {
      type: 'module',
    });
    worker.onmessage = (event: MessageEvent<VcdWorkerResponse>) => {
      const response = event.data;
      const pending = this.pending.get(response.id);
      if (!pending) return;

      // Progress is a stream, not a completion; the request stays open.
      if (response.kind === 'progress') {
        pending.onProgress?.(response.percent);
        return;
      }

      this.pending.delete(response.id);
      if (response.kind === 'error') pending.reject(response.message);
      else pending.resolve(response);
    };

    worker.onerror = () => {
      for (const pending of this.pending.values()) pending.reject('The VCD worker crashed.');
      this.pending.clear();
    };

    this.worker = worker;
    return worker;
  }

  private send(
    request: VcdWorkerRequest,
    onProgress?: (percent: number) => void,
  ): Promise<Result<VcdWorkerResponse>> {
    const worker = this.ensureWorker();
    const id = this.nextRequestId++;

    return new Promise<Result<VcdWorkerResponse>>((resolve) => {
      this.pending.set(id, {
        resolve: (response) => resolve(ok(response)),
        reject: (message) => resolve(err(domainError('TRANSPORT_FAILED', message))),
        ...(onProgress ? { onProgress } : {}),
      });

      worker.postMessage({ ...request, id });
    });
  }
}

async function readSource(source: VcdSource): Promise<Result<string>> {
  try {
    if (source.kind === 'text') return ok(source.text);
    if (source.kind === 'file') return ok(await source.file.text());

    const response = await fetch(source.url);
    if (!response.ok) {
      return err(domainError('NOT_FOUND', `Could not fetch ${source.url}: ${response.status}`));
    }
    return ok(await response.text());
  } catch (cause) {
    const message = cause instanceof Error ? cause.message : 'Could not read the VCD source.';
    return err(domainError('TRANSPORT_FAILED', message, { cause }));
  }
}

const unexpected = (kind: string) =>
  domainError('UNKNOWN', `VCD worker returned an unexpected "${kind}" response.`);
