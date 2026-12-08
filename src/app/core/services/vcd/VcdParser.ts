import type { VcdSignal } from '../../domain/models/vcd';
import type { VcdIndex, VcdScopeNode, VcdSignalTrack } from './VcdIndex';

/**
 * IEEE 1364 VCD parser.
 *
 * Written as a single forward pass over the text with a hand-rolled tokenizer
 * rather than `split(/\s+/)`: splitting a multi-hundred-megabyte dump
 * materialises an array of tens of millions of short strings, which exhausts
 * memory long before parsing finishes. This walks character offsets and slices
 * only the tokens it actually keeps.
 *
 * Value changes are accumulated per signal in growable arrays and frozen into
 * `BigInt64Array`s at the end, so the hot query path reads a typed array.
 */

const SCALAR_LEVELS = new Set(['0', '1', 'x', 'X', 'z', 'Z', 'u', 'U', '-', 'h', 'H', 'l', 'L', 'w', 'W']);

interface MutableTrack {
  signal: VcdSignal;
  times: bigint[];
  values: string[];
}

export interface VcdParseOptions {
  /** Invoked with 0..100 as the scan advances. */
  readonly onProgress?: (percent: number) => void;
  /** How often to report progress, in bytes scanned. */
  readonly progressInterval?: number;
}

const DEFAULT_PROGRESS_INTERVAL = 4 * 1024 * 1024;

export class VcdParser {
  parse(text: string, options: VcdParseOptions = {}): VcdIndex {
    const warnings: string[] = [];

    // `$var` maps a short identifier code to one or more declared signals; the
    // same code is reused when a net is declared in several scopes.
    const tracksByCode = new Map<string, MutableTrack[]>();
    const signals: VcdSignal[] = [];
    const scopeStack: VcdScopeNode[] = [];
    const root: VcdScopeNode = {
      key: '',
      name: '',
      children: [],
      signalIds: [],
    };
    scopeStack.push(root);

    let timescale = '1ps';
    let timescaleFemtoseconds = 1_000n;
    let currentTime = 0n;
    let minTime: bigint | null = null;
    let maxTime = 0n;
    let sawTimestamp = false;

    const length = text.length;
    const progressInterval = options.progressInterval ?? DEFAULT_PROGRESS_INTERVAL;
    let nextProgressAt = progressInterval;
    let offset = 0;
    let inDefinitions = true;

    const reportProgress = () => {
      if (!options.onProgress || offset < nextProgressAt) return;
      nextProgressAt = offset + progressInterval;
      options.onProgress(Math.min(99, Math.round((offset / Math.max(1, length)) * 100)));
    };

    const skipWhitespace = () => {
      while (offset < length) {
        const code = text.charCodeAt(offset);
        // space, tab, LF, CR, FF, VT
        if (code === 32 || (code >= 9 && code <= 13)) offset += 1;
        else break;
      }
    };

    const readToken = (): string | null => {
      skipWhitespace();
      if (offset >= length) return null;

      const start = offset;
      while (offset < length) {
        const code = text.charCodeAt(offset);
        if (code === 32 || (code >= 9 && code <= 13)) break;
        offset += 1;
      }
      return text.slice(start, offset);
    };

    /** Everything up to `$end`, used by the free-text declaration sections. */
    const readUntilEnd = (): string => {
      const parts: string[] = [];
      for (;;) {
        const token = readToken();
        if (token === null || token === '$end') break;
        parts.push(token);
      }
      return parts.join(' ');
    };

    const recordChange = (code: string, value: string) => {
      const tracks = tracksByCode.get(code);
      if (!tracks) return;

      for (const track of tracks) {
        // A dump can repeat the value already in effect (notably in
        // `$dumpvars`); keeping duplicates inflates the index and produces
        // zero-width segments, so they are collapsed here.
        const count = track.times.length;
        if (count > 0 && track.times[count - 1] === currentTime) {
          track.values[count - 1] = value;
          continue;
        }
        if (count > 0 && track.values[count - 1] === value) continue;

        track.times.push(currentTime);
        track.values.push(value);
      }
    };

    while (offset < length) {
      reportProgress();
      const token = readToken();
      if (token === null) break;

      if (token.charCodeAt(0) === 36 /* $ */) {
        switch (token) {
          case '$timescale': {
            const raw = readUntilEnd().replace(/\s+/g, '');
            if (raw) {
              timescale = raw;
              const parsed = parseTimescaleFemtoseconds(raw);
              if (parsed === null) warnings.push(`Unrecognised timescale "${raw}"; assuming 1ps.`);
              else timescaleFemtoseconds = parsed;
            }
            break;
          }

          case '$scope': {
            // `$scope <type> <name> $end`
            readToken();
            const name = readToken() ?? '';
            readUntilEnd();

            const parent = scopeStack[scopeStack.length - 1];
            const key = parent.key ? `${parent.key}.${name}` : name;
            const existing = parent.children.find((child) => child.key === key);
            const node: VcdScopeNode = existing ?? {
              key,
              name,
              children: [],
              signalIds: [],
            };
            if (!existing) parent.children.push(node);
            scopeStack.push(node);
            break;
          }

          case '$upscope':
            readUntilEnd();
            if (scopeStack.length > 1) scopeStack.pop();
            break;

          case '$var': {
            // `$var <type> <width> <code> <name> [<bit-range>] $end`
            const type = readToken() ?? 'wire';
            const width = Number.parseInt(readToken() ?? '1', 10);
            const code = readToken() ?? '';
            const name = readToken() ?? '';
            const trailing = readUntilEnd().trim();

            const scope = scopeStack[scopeStack.length - 1];
            const signal: VcdSignal = {
              id: signals.length,
              // A vector's declared range belongs on the name so the browser
              // shows `data[7:0]` the way the RTL declares it.
              name: trailing && trailing.startsWith('[') ? `${name}${trailing}` : name,
              scope: scope.key,
              width: Number.isFinite(width) && width > 0 ? width : 1,
              type,
            };

            signals.push(signal);
            scope.signalIds.push(signal.id);

            const track: MutableTrack = { signal, times: [], values: [] };
            const existing = tracksByCode.get(code);
            if (existing) existing.push(track);
            else tracksByCode.set(code, [track]);
            break;
          }

          case '$enddefinitions':
            readUntilEnd();
            inDefinitions = false;
            break;

          case '$dumpvars':
          case '$dumpon':
          case '$dumpoff':
          case '$dumpall':
            // Section markers only; the value changes inside them are read by
            // the main loop exactly like any others.
            break;

          case '$end':
            break;

          default:
            // `$date`, `$version`, `$comment` and any vendor extension.
            readUntilEnd();
            break;
        }
        continue;
      }

      const first = token.charCodeAt(0);

      if (first === 35 /* # */) {
        const parsed = parseTimestamp(token.slice(1));
        if (parsed === null) {
          warnings.push(`Ignored malformed timestamp "${token}".`);
          continue;
        }
        // Dumps are expected to be monotonic; a step backwards would corrupt
        // every binary search, so it is dropped rather than trusted.
        if (sawTimestamp && parsed < currentTime) {
          warnings.push(`Ignored out-of-order timestamp ${parsed} after ${currentTime}.`);
          continue;
        }
        currentTime = parsed;
        sawTimestamp = true;
        if (minTime === null) minTime = parsed;
        if (parsed > maxTime) maxTime = parsed;
        continue;
      }

      if (inDefinitions) continue;

      if (first === 98 /* b */ || first === 66 /* B */) {
        const value = token.slice(1);
        const code = readToken();
        if (code) recordChange(code, value.toLowerCase());
        continue;
      }

      if (first === 114 /* r */ || first === 82 /* R */) {
        const value = token.slice(1);
        const code = readToken();
        if (code) recordChange(code, value);
        continue;
      }

      if (first === 115 /* s */ || first === 83 /* S */) {
        const value = token.slice(1);
        const code = readToken();
        if (code) recordChange(code, value);
        continue;
      }

      if (SCALAR_LEVELS.has(token[0])) {
        // Scalar changes are written without a separator: `1!`, `0"`, `x#`.
        const level = token[0].toLowerCase();
        const code = token.slice(1);
        if (code) recordChange(code, level);
        else {
          const separate = readToken();
          if (separate) recordChange(separate, level);
        }
        continue;
      }

      // Anything else is unrecognised; skip it rather than abort the parse.
    }

    const tracks: VcdSignalTrack[] = [];
    for (const list of tracksByCode.values()) {
      for (const track of list) tracks.push(freezeTrack(track));
    }
    tracks.sort((left, right) => left.signal.id - right.signal.id);

    options.onProgress?.(100);

    return {
      timescale,
      timescaleFemtoseconds,
      minTime: minTime ?? 0n,
      maxTime: maxTime > (minTime ?? 0n) ? maxTime : (minTime ?? 0n) + 1n,
      signals,
      tracks,
      root,
      warnings,
    };
  }
}

function freezeTrack(track: MutableTrack): VcdSignalTrack {
  const times = new BigInt64Array(track.times.length);
  for (let index = 0; index < track.times.length; index += 1) times[index] = track.times[index];
  return { signal: track.signal, times, values: track.values };
}

function parseTimestamp(raw: string): bigint | null {
  if (!raw || !/^\d+$/.test(raw)) return null;
  try {
    return BigInt(raw);
  } catch {
    return null;
  }
}

const TIMESCALE_UNITS: ReadonlyArray<readonly [string, bigint]> = [
  ['fs', 1n],
  ['ps', 1_000n],
  ['ns', 1_000_000n],
  ['us', 1_000_000_000n],
  ['ms', 1_000_000_000_000n],
  ['s', 1_000_000_000_000_000n],
];

/** `1ps` → 1000 femtoseconds. Returns null for an unrecognised unit. */
export function parseTimescaleFemtoseconds(raw: string): bigint | null {
  const match = /^(\d+)\s*([munpf]?s)$/i.exec(raw.replace(/\s+/g, ''));
  if (!match) return null;

  const magnitude = BigInt(match[1]);
  const unit = match[2].toLowerCase();
  const found = TIMESCALE_UNITS.find(([name]) => name === unit);
  if (!found) return null;

  return magnitude * found[1];
}

export const vcdParser = new VcdParser();
