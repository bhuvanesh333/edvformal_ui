import type { VcdSignal } from '../../domain/models/vcd';

/**
 * The parsed form of a VCD, laid out for query speed rather than for parsing
 * convenience.
 *
 * Per signal the value changes live in two parallel arrays — a `BigInt64Array`
 * of times and a string array of values — rather than an array of pair objects.
 * A medium testbench dump holds millions of changes; one object per change is
 * both an allocation the GC has to walk and a cache miss per lookup, and it was
 * measurably the difference between a viewer that scrubs smoothly and one that
 * stutters. The columnar form also lets a binary search touch only the time
 * column.
 */
export interface VcdSignalTrack {
  readonly signal: VcdSignal;
  /** Ascending change times. Length matches `values`. */
  readonly times: BigInt64Array;
  /** Value at and after the corresponding time, as written in the file. */
  readonly values: readonly string[];
}

export interface VcdScopeNode {
  readonly key: string;
  readonly name: string;
  readonly children: VcdScopeNode[];
  readonly signalIds: number[];
}

export interface VcdIndex {
  readonly timescale: string;
  /** Femtoseconds per tick; used for frequency and absolute-time readouts. */
  readonly timescaleFemtoseconds: bigint;
  readonly minTime: bigint;
  readonly maxTime: bigint;
  readonly signals: readonly VcdSignal[];
  readonly tracks: readonly VcdSignalTrack[];
  readonly root: VcdScopeNode;
  /** Non-fatal problems encountered while parsing. */
  readonly warnings: readonly string[];
}

/**
 * Index of the change in effect at `time` — the last one at or before it.
 *
 * Returns 0 when the signal's first change is later than `time`, so a caller
 * drawing from the left edge still renders the segment that crosses it. Callers
 * needing to distinguish "before the signal existed" compare `times[0]`.
 */
export function indexAt(times: BigInt64Array, time: bigint): number {
  let low = 0;
  let high = times.length - 1;
  let result = 0;

  while (low <= high) {
    const middle = (low + high) >> 1;
    if (times[middle] <= time) {
      result = middle;
      low = middle + 1;
    } else {
      high = middle - 1;
    }
  }
  return result;
}

/**
 * Exclusive end index for drawing up to `time`: the first change after it, plus
 * one, so the segment leaving the right edge is drawn to its true end.
 */
export function indexAfter(times: BigInt64Array, time: bigint): number {
  let low = 0;
  let high = times.length;

  while (low < high) {
    const middle = (low + high) >> 1;
    if (times[middle] <= time) low = middle + 1;
    else high = middle;
  }
  return Math.min(times.length, low + 1);
}

/** Value in effect at `time`, or `'x'` before the signal's first change. */
export function valueAt(track: VcdSignalTrack, time: bigint): string {
  if (track.times.length === 0) return 'x';
  if (time < track.times[0]) return 'x';
  return track.values[indexAt(track.times, time)];
}
