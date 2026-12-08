/// <reference lib="webworker" />
import { VcdParser } from '@core/services/vcd/VcdParser';
import { VcdQueryEngine } from '@core/services/vcd/VcdQueryEngine';
import type { VcdWorkerRequest, VcdWorkerResponse } from './workerProtocol';

/**
 * The VCD engine, off the main thread.
 *
 * Parsing a large dump takes seconds and produces arrays with millions of
 * entries. Doing that on the main thread freezes the UI outright, and shipping
 * the parsed index back over `postMessage` would copy it. So the index stays
 * here for the session's lifetime and only query *results* — already decimated
 * to what the canvas can draw — cross the boundary.
 *
 * This mirrors how the Angular application worked, where the engine was a
 * separate native process behind Electron IPC.
 */

const parser = new VcdParser();
const engines = new Map<number, VcdQueryEngine>();
let nextSessionId = 1;

const post = (message: VcdWorkerResponse) => {
  self.postMessage(message);
};

const requireEngine = (sessionId: number): VcdQueryEngine => {
  const engine = engines.get(sessionId);
  if (!engine) throw new Error(`No open VCD session ${sessionId}.`);
  return engine;
};

self.onmessage = (event: MessageEvent<VcdWorkerRequest>) => {
  const request = event.data;

  try {
    switch (request.kind) {
      case 'open': {
        const index = parser.parse(request.text, {
          onProgress: (percent) => post({ kind: 'progress', id: request.id, percent }),
        });

        const sessionId = nextSessionId++;
        const engine = new VcdQueryEngine(index);
        engines.set(sessionId, engine);

        post({
          kind: 'opened',
          id: request.id,
          session: {
            sessionId,
            timescale: engine.timescale,
            minTime: engine.minTime.toString(),
            maxTime: engine.maxTime.toString(),
            signalCount: engine.signals.length,
          },
          warnings: engine.warnings,
        });
        break;
      }

      case 'hierarchy':
        post({
          kind: 'hierarchy',
          id: request.id,
          signals: requireEngine(request.sessionId).signals,
        });
        break;

      case 'search':
        post({
          kind: 'search',
          id: request.id,
          signals: requireEngine(request.sessionId).search(request.query, request.limit),
        });
        break;

      case 'range':
        post({
          kind: 'range',
          id: request.id,
          result: requireEngine(request.sessionId).range(
            request.signalIds,
            BigInt(request.start),
            BigInt(request.end),
            request.pixelWidth,
          ),
        });
        break;

      case 'trace':
        post({
          kind: 'range',
          id: request.id,
          result: requireEngine(request.sessionId).trace(
            request.signalIds,
            BigInt(request.start),
            BigInt(request.end),
          ),
        });
        break;

      case 'valuesAt':
        post({
          kind: 'values',
          id: request.id,
          values: requireEngine(request.sessionId).valuesAt(request.signalIds, BigInt(request.time)),
        });
        break;

      case 'findTransition':
        post({
          kind: 'transition',
          id: request.id,
          result: requireEngine(request.sessionId).findTransition(
            request.signalIds,
            BigInt(request.from),
            request.direction,
            request.mode,
            request.value,
          ),
        });
        break;

      case 'compare': {
        const left = requireEngine(request.leftSessionId);
        const right = requireEngine(request.rightSessionId);

        post({
          kind: 'comparison',
          id: request.id,
          result: left.compare(
            { engine: left, signalId: request.leftSignalId },
            { engine: right, signalId: request.rightSignalId },
            BigInt(request.start),
            BigInt(request.end),
            request.operation,
            request.unknownPolicy,
            request.rightOffset,
            request.mask,
          ),
        });
        break;
      }

      case 'close':
        engines.delete(request.sessionId);
        post({ kind: 'closed', id: request.id });
        break;
    }
  } catch (cause) {
    post({
      kind: 'error',
      id: request.id,
      message: cause instanceof Error ? cause.message : 'VCD worker failed.',
    });
  }
};
