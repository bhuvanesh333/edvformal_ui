import type {
  VcdComparisonOperator,
  VcdComparisonResult,
  VcdComparisonSummary,
  VcdComparisonUnknownPolicy,
  VcdRangeResult,
  VcdSignal,
  VcdTransitionSearchMode,
  VcdTransitionSearchResult,
} from '../../domain/models/vcd';
import { qualifiedSignalPath } from '../../domain/models/vcd';
import { indexAfter, indexAt, valueAt, type VcdIndex, type VcdSignalTrack } from './VcdIndex';

/**
 * Query layer over a parsed VCD.
 *
 * Everything the viewer asks of the engine lives here: decimated range reads
 * for drawing, exact traces for measurement, point lookups for the cursor,
 * transition search, and pairwise comparison. Kept separate from the parser so
 * a session can be re-queried at any zoom without re-parsing, and so the whole
 * layer is testable without a worker or a file.
 */
export class VcdQueryEngine {
  constructor(private readonly index: VcdIndex) {}

  get timescale(): string {
    return this.index.timescale;
  }

  get minTime(): bigint {
    return this.index.minTime;
  }

  get maxTime(): bigint {
    return this.index.maxTime;
  }

  get signals(): readonly VcdSignal[] {
    return this.index.signals;
  }

  get warnings(): readonly string[] {
    return this.index.warnings;
  }

  trackFor(signalId: number): VcdSignalTrack | undefined {
    return this.index.tracks[signalId]?.signal.id === signalId
      ? this.index.tracks[signalId]
      : this.index.tracks.find((track) => track.signal.id === signalId);
  }

  search(query: string, limit = 200): readonly VcdSignal[] {
    const needle = query.trim().toLowerCase();
    if (!needle) return this.index.signals.slice(0, limit);

    const matches: VcdSignal[] = [];
    for (const signal of this.index.signals) {
      if (qualifiedSignalPath(signal).toLowerCase().includes(needle)) {
        matches.push(signal);
        if (matches.length >= limit) break;
      }
    }
    return matches;
  }

  /**
   * Changes for drawing, decimated to at most `pixelWidth` points per signal.
   *
   * A 4000-pixel-wide canvas cannot show more than 4000 distinct columns, so
   * returning every change in a densely-toggling clock is wasted transfer and
   * wasted draw calls. Decimation keeps the first change in each pixel bucket
   * plus any bucket containing an unknown value, because an `x` glitch that
   * happens to fall mid-bucket is exactly what the engineer is looking for and
   * must never be averaged away.
   */
  range(signalIds: readonly number[], start: bigint, end: bigint, pixelWidth: number): VcdRangeResult {
    const span = end > start ? end - start : 1n;
    const columns = BigInt(Math.max(1, Math.floor(pixelWidth)));
    const result: Record<string, Array<readonly [string, string]>> = {};

    for (const signalId of signalIds) {
      const track = this.trackFor(signalId);
      if (!track || track.times.length === 0) {
        result[String(signalId)] = [];
        continue;
      }

      const from = indexAt(track.times, start);
      const to = indexAfter(track.times, end);
      const changes: Array<readonly [string, string]> = [];

      let lastBucket = -1n;
      for (let index = from; index < to; index += 1) {
        const time = track.times[index];
        const value = track.values[index];
        const bucket = ((time - start) * columns) / span;
        const unknown = hasUnknownBits(value);

        // Always keep the segment crossing the left edge, every bucket's first
        // change, and every unknown value regardless of bucket.
        if (index === from || bucket !== lastBucket || unknown) {
          changes.push([time.toString(), value]);
          lastBucket = bucket;
        }
      }

      result[String(signalId)] = changes;
    }

    return result;
  }

  /** Exact changes in `[start, end]`, undecimated. */
  trace(signalIds: readonly number[], start: bigint, end: bigint): VcdRangeResult {
    const result: Record<string, Array<readonly [string, string]>> = {};

    for (const signalId of signalIds) {
      const track = this.trackFor(signalId);
      if (!track || track.times.length === 0) {
        result[String(signalId)] = [];
        continue;
      }

      const from = indexAt(track.times, start);
      const to = indexAfter(track.times, end);
      const changes: Array<readonly [string, string]> = [];
      for (let index = from; index < to; index += 1) {
        changes.push([track.times[index].toString(), track.values[index]]);
      }
      result[String(signalId)] = changes;
    }

    return result;
  }

  valuesAt(signalIds: readonly number[], time: bigint): Readonly<Record<string, string>> {
    const values: Record<string, string> = {};
    for (const signalId of signalIds) {
      const track = this.trackFor(signalId);
      values[String(signalId)] = track ? valueAt(track, time) : 'x';
    }
    return values;
  }

  /**
   * Nearest matching transition from `from`, scanning in `direction`.
   *
   * Searches all requested signals in parallel and returns whichever match is
   * closest, so "next transition" on a multi-signal selection behaves as the
   * engineer expects rather than favouring the first signal in the list.
   */
  findTransition(
    signalIds: readonly number[],
    from: bigint,
    direction: -1 | 1,
    mode: VcdTransitionSearchMode,
    value?: string,
  ): VcdTransitionSearchResult | null {
    let best: VcdTransitionSearchResult | null = null;
    let bestTime: bigint | null = null;

    for (const signalId of signalIds) {
      const track = this.trackFor(signalId);
      if (!track || track.times.length === 0) continue;

      const found = searchTrack(track, from, direction, mode, value);
      if (!found) continue;

      const time = BigInt(found.time);
      if (bestTime === null || (direction === 1 ? time < bestTime : time > bestTime)) {
        best = found;
        bestTime = time;
      }
    }

    return best;
  }

  /**
   * Sample-by-sample comparison of two traces.
   *
   * Walks the merged transition set of both signals rather than sampling on a
   * fixed grid: a mismatch lasting less than one pixel still has to be counted,
   * and grid sampling would step straight over it. The returned `transitions`
   * are the mismatch waveform (`0`/`1`, or the xor value) so the viewer can
   * draw it as an ordinary signal.
   */
  compare(
    left: { engine: VcdQueryEngine; signalId: number },
    right: { engine: VcdQueryEngine; signalId: number },
    start: bigint,
    end: bigint,
    operation: VcdComparisonOperator,
    unknownPolicy: VcdComparisonUnknownPolicy,
    rightOffset: number,
    mask?: string,
  ): VcdComparisonResult {
    const leftTrack = left.engine.trackFor(left.signalId);
    const rightTrack = right.engine.trackFor(right.signalId);

    if (!leftTrack || !rightTrack) {
      return { transitions: [], summary: emptySummary() };
    }

    const offset = BigInt(Math.trunc(rightOffset));
    const width = Math.max(leftTrack.signal.width, rightTrack.signal.width);
    const maskBits = normalizeMask(mask, width);

    const boundaries = mergedBoundaries(leftTrack, rightTrack, start, end, offset);
    const transitions: Array<readonly [string, string]> = [];
    const perBitMismatch = new Array<bigint>(width).fill(0n);

    let comparedTicks = 0n;
    let mismatchTicks = 0n;
    let unknownTicks = 0n;
    let mismatchIntervals = 0;
    let firstMismatch: bigint | null = null;
    let lastMismatch: bigint | null = null;
    let previousState: string | null = null;
    let wasMismatch = false;

    for (let index = 0; index < boundaries.length; index += 1) {
      const time = boundaries[index];
      const nextTime = index + 1 < boundaries.length ? boundaries[index + 1] : end + 1n;
      const duration = nextTime > time ? nextTime - time : 0n;
      if (duration <= 0n) continue;

      const leftValue = toBits(valueAt(leftTrack, time), width);
      const rightValue = toBits(valueAt(rightTrack, time - offset), width);

      const sample = compareBits(leftValue, rightValue, operation, unknownPolicy, maskBits);

      comparedTicks += duration;
      if (sample.unknown) unknownTicks += duration;

      if (sample.mismatch) {
        mismatchTicks += duration;
        if (firstMismatch === null) firstMismatch = time;
        lastMismatch = time;
        if (!wasMismatch) mismatchIntervals += 1;

        for (let bit = 0; bit < width; bit += 1) {
          if (sample.bitMismatch[bit]) perBitMismatch[bit] += duration;
        }
      }
      wasMismatch = sample.mismatch;

      if (sample.state !== previousState) {
        transitions.push([time.toString(), sample.state]);
        previousState = sample.state;
      }
    }

    return {
      transitions,
      summary: {
        comparedTicks: comparedTicks.toString(),
        mismatchTicks: mismatchTicks.toString(),
        unknownTicks: unknownTicks.toString(),
        mismatchIntervals,
        firstMismatch: firstMismatch === null ? null : firstMismatch.toString(),
        lastMismatch: lastMismatch === null ? null : lastMismatch.toString(),
        perBitMismatchTicks: perBitMismatch.map((ticks) => ticks.toString()),
      },
    };
  }
}

function searchTrack(
  track: VcdSignalTrack,
  from: bigint,
  direction: -1 | 1,
  mode: VcdTransitionSearchMode,
  value?: string,
): VcdTransitionSearchResult | null {
  const anchor = indexAt(track.times, from);
  const target = value?.trim().toLowerCase();

  const matches = (index: number): boolean => {
    const current = track.values[index];
    const previous = index > 0 ? track.values[index - 1] : null;

    switch (mode) {
      case 'transition':
        return previous === null || previous !== current;
      case 'rising':
        return isLow(previous) && isHigh(current);
      case 'falling':
        return isHigh(previous) && isLow(current);
      case 'value':
        if (!target) return false;
        return matchesValue(current, target, track.signal.width);
    }
  };

  if (direction === 1) {
    // Start past the change already in effect so "next" advances.
    const begin = track.times[anchor] > from ? anchor : anchor + 1;
    for (let index = begin; index < track.times.length; index += 1) {
      if (track.times[index] <= from) continue;
      if (matches(index)) {
        return {
          signalId: track.signal.id,
          time: track.times[index].toString(),
          value: track.values[index],
        };
      }
    }
    return null;
  }

  for (let index = Math.min(anchor, track.times.length - 1); index >= 0; index -= 1) {
    if (track.times[index] >= from) continue;
    if (matches(index)) {
      return {
        signalId: track.signal.id,
        time: track.times[index].toString(),
        value: track.values[index],
      };
    }
  }
  return null;
}

const isHigh = (value: string | null): boolean => value === '1' || value === 'h';
const isLow = (value: string | null): boolean => value === '0' || value === 'l';

function matchesValue(current: string, target: string, width: number): boolean {
  if (current.toLowerCase() === target) return true;

  const bits = toBits(current, width);
  if (bits.toLowerCase() === target) return true;

  // Accept a decimal or hex literal typed by the user.
  if (/^[01]+$/.test(bits)) {
    const numeric = BigInt(`0b${bits}`);
    if (/^\d+$/.test(target) && numeric === BigInt(target)) return true;
    if (/^(0x)?[\da-f]+$/i.test(target)) {
      try {
        return numeric === BigInt(target.startsWith('0x') ? target : `0x${target}`);
      } catch {
        return false;
      }
    }
  }
  return false;
}

/** Every time either trace changes inside the window, plus the window start. */
function mergedBoundaries(
  left: VcdSignalTrack,
  right: VcdSignalTrack,
  start: bigint,
  end: bigint,
  rightOffset: bigint,
): bigint[] {
  const times = new Set<bigint>([start]);

  const leftFrom = indexAt(left.times, start);
  const leftTo = indexAfter(left.times, end);
  for (let index = leftFrom; index < leftTo; index += 1) {
    const time = left.times[index];
    if (time > start && time <= end) times.add(time);
  }

  // The reference trace is shifted, so its change times move into primary time.
  const rightFrom = indexAt(right.times, start - rightOffset);
  const rightTo = indexAfter(right.times, end - rightOffset);
  for (let index = rightFrom; index < rightTo; index += 1) {
    const time = right.times[index] + rightOffset;
    if (time > start && time <= end) times.add(time);
  }

  return [...times].sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
}

interface BitComparison {
  readonly state: string;
  readonly mismatch: boolean;
  readonly unknown: boolean;
  readonly bitMismatch: readonly boolean[];
}

function compareBits(
  left: string,
  right: string,
  operation: VcdComparisonOperator,
  unknownPolicy: VcdComparisonUnknownPolicy,
  mask: readonly boolean[],
): BitComparison {
  const width = mask.length;
  const bitMismatch = new Array<boolean>(width).fill(false);
  let anyUnknown = false;
  let anyMismatch = false;
  const xorBits: string[] = [];

  for (let bit = 0; bit < width; bit += 1) {
    const leftBit = left[bit] ?? 'x';
    const rightBit = right[bit] ?? 'x';
    const unknown = !isBinaryBit(leftBit) || !isBinaryBit(rightBit);
    if (unknown) anyUnknown = true;

    if (!mask[bit]) {
      xorBits.push('0');
      continue;
    }

    let differs: boolean;
    if (unknown) {
      // 'wildcard' treats an unknown as matching anything; 'propagate' makes
      // the whole sample unknown; 'strict' counts it as a difference.
      if (unknownPolicy === 'wildcard') differs = false;
      else if (unknownPolicy === 'propagate') differs = false;
      else differs = leftBit !== rightBit;
    } else {
      differs = leftBit !== rightBit;
    }

    if (differs) {
      anyMismatch = true;
      bitMismatch[bit] = true;
    }
    xorBits.push(unknown && unknownPolicy === 'propagate' ? 'x' : differs ? '1' : '0');
  }

  if (operation === 'xor') {
    const state = xorBits.join('');
    return { state, mismatch: anyMismatch, unknown: anyUnknown, bitMismatch };
  }

  const equal = !anyMismatch;
  const failing = operation === 'equal' ? !equal : equal;
  const state = anyUnknown && unknownPolicy === 'propagate' ? 'x' : failing ? '1' : '0';

  return { state, mismatch: failing, unknown: anyUnknown, bitMismatch };
}

const isBinaryBit = (bit: string): boolean => bit === '0' || bit === '1';

/** Left-pads / truncates a VCD value to exactly `width` bits. */
export function toBits(value: string, width: number): string {
  const normalized = value.trim().toLowerCase();

  // A single unknown level stands for the whole vector.
  if (normalized.length === 1 && /[xzu-]/.test(normalized)) return normalized.repeat(width);
  if (normalized.length >= width) return normalized.slice(normalized.length - width);

  // VCD omits leading zeros; an unknown leading bit extends instead.
  const pad = /^[01]/.test(normalized) ? '0' : (normalized[0] ?? 'x');
  return normalized.padStart(width, pad);
}

function normalizeMask(mask: string | undefined, width: number): readonly boolean[] {
  if (!mask || !/^[01]+$/.test(mask.trim())) return new Array<boolean>(width).fill(true);

  const bits = toBits(mask.trim(), width);
  return Array.from({ length: width }, (_, index) => bits[index] === '1');
}

const hasUnknownBits = (value: string): boolean => /[^01]/.test(value);

function emptySummary(): VcdComparisonSummary {
  return {
    comparedTicks: '0',
    mismatchTicks: '0',
    unknownTicks: '0',
    mismatchIntervals: 0,
    firstMismatch: null,
    lastMismatch: null,
    perBitMismatchTicks: [],
  };
}
