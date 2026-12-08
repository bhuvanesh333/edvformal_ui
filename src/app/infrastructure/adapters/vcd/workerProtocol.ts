import type {
  VcdComparisonResult,
  VcdRangeResult,
  VcdSession,
  VcdSignal,
  VcdTransitionSearchMode,
  VcdTransitionSearchResult,
} from '@core/domain/models/vcd';

/**
 * Message protocol between the main thread and the VCD worker.
 *
 * Every request carries a correlation id because several queries are in flight
 * at once — a range load for the visible window, a cursor read, and a
 * comparison can all be outstanding while the user drags the viewport.
 */

export type VcdWorkerRequest =
  | {
      readonly kind: 'open';
      readonly id: number;
      readonly text: string;
      readonly name: string;
    }
  | {
      readonly kind: 'hierarchy';
      readonly id: number;
      readonly sessionId: number;
    }
  | {
      readonly kind: 'search';
      readonly id: number;
      readonly sessionId: number;
      readonly query: string;
      readonly limit: number;
    }
  | {
      readonly kind: 'range';
      readonly id: number;
      readonly sessionId: number;
      readonly signalIds: readonly number[];
      readonly start: string;
      readonly end: string;
      readonly pixelWidth: number;
    }
  | {
      readonly kind: 'trace';
      readonly id: number;
      readonly sessionId: number;
      readonly signalIds: readonly number[];
      readonly start: string;
      readonly end: string;
    }
  | {
      readonly kind: 'valuesAt';
      readonly id: number;
      readonly sessionId: number;
      readonly signalIds: readonly number[];
      readonly time: string;
    }
  | {
      readonly kind: 'findTransition';
      readonly id: number;
      readonly sessionId: number;
      readonly signalIds: readonly number[];
      readonly from: string;
      readonly direction: -1 | 1;
      readonly mode: VcdTransitionSearchMode;
      readonly value?: string;
    }
  | {
      readonly kind: 'compare';
      readonly id: number;
      readonly leftSessionId: number;
      readonly leftSignalId: number;
      readonly rightSessionId: number;
      readonly rightSignalId: number;
      readonly start: string;
      readonly end: string;
      readonly operation: 'equal' | 'not-equal' | 'xor';
      readonly unknownPolicy: 'strict' | 'wildcard' | 'propagate';
      readonly rightOffset: number;
      readonly mask?: string;
    }
  | { readonly kind: 'close'; readonly id: number; readonly sessionId: number };

export type VcdWorkerResponse =
  | { readonly kind: 'progress'; readonly id: number; readonly percent: number }
  | {
      readonly kind: 'opened';
      readonly id: number;
      readonly session: VcdSession;
      readonly warnings: readonly string[];
    }
  | {
      readonly kind: 'hierarchy';
      readonly id: number;
      readonly signals: readonly VcdSignal[];
    }
  | {
      readonly kind: 'search';
      readonly id: number;
      readonly signals: readonly VcdSignal[];
    }
  | {
      readonly kind: 'range';
      readonly id: number;
      readonly result: VcdRangeResult;
    }
  | {
      readonly kind: 'values';
      readonly id: number;
      readonly values: Readonly<Record<string, string>>;
    }
  | {
      readonly kind: 'transition';
      readonly id: number;
      readonly result: VcdTransitionSearchResult | null;
    }
  | {
      readonly kind: 'comparison';
      readonly id: number;
      readonly result: VcdComparisonResult;
    }
  | { readonly kind: 'closed'; readonly id: number }
  | { readonly kind: 'error'; readonly id: number; readonly message: string };
