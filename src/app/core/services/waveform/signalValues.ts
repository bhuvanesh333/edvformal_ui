import type { VcdSignal } from '../../domain/models/vcd';
import type { SignalRadix } from '../../domain/models/waveform';

/**
 * Value formatting and bit slicing.
 *
 * Ported from Edva_ui so a layout saved by either application renders
 * identically. Every function is total: an unknown or malformed value is passed
 * through rather than throwing, because a dump legitimately contains `x` and
 * `z` and the viewer must still draw the row.
 */

/**
 * Declared bit numbers, most significant first.
 *
 * A name carrying an explicit range (`data[7:0]`, or the ascending `data[0:7]`)
 * is honoured so expanded bits are labelled the way the RTL declares them;
 * without one the bits are numbered `width-1 … 0`.
 */
export function busBitNumbers(signal: VcdSignal): number[] {
  const match = /\[\s*(\d+)\s*:\s*(\d+)\s*\]\s*$/.exec(signal.name);
  if (!match) return Array.from({ length: signal.width }, (_, index) => signal.width - index - 1);

  const first = Number(match[1]);
  const last = Number(match[2]);
  const direction = first <= last ? 1 : -1;

  return Array.from({ length: signal.width }, (_, index) => first + index * direction).filter((bit) =>
    direction > 0 ? bit <= last : bit >= last,
  );
}

/** `data[7:0]` → `data`; used where the range is shown separately. */
export function busBaseName(name: string): string {
  return name.replace(/\s*\[\s*\d+\s*:\s*\d+\s*\]\s*$/, '');
}

/** `data[7:0]` → `[7:0]`. */
export function bitRangeSuffix(signal: VcdSignal): string {
  const match = /(\[\s*\d+\s*:\s*\d+\s*\])\s*$/.exec(signal.name);
  if (match) return match[1].replace(/\s+/g, '');
  return signal.width > 1 ? `[${signal.width - 1}:0]` : '';
}

/**
 * Pads or truncates a VCD value to exactly `width` bits, msb first.
 *
 * VCD omits leading zeros, and writes a single `x`/`z` to mean the whole
 * vector, so a raw value cannot be indexed by bit position until it is
 * normalised here.
 */
export function normalizedVector(value: string, width: number): string {
  const normalized = value.toLowerCase();
  if (normalized.length === 1 && /[xz]/.test(normalized)) return normalized.repeat(width);
  if (normalized.length >= width) return normalized.slice(-width);
  return normalized.padStart(width, /^[xz]/.test(normalized) ? normalized[0] : '0');
}

export function vectorBitValue(value: string, width: number, vectorIndex: number): string {
  return normalizedVector(value, width)[vectorIndex] ?? 'x';
}

/**
 * Projects a vector's changes onto one bit, collapsing runs where that bit is
 * unchanged. Without the collapse an expanded 32-bit bus would draw 32 rows
 * each carrying every vector transition, most of them zero-width.
 */
export function bitTransitions(
  changes: ReadonlyArray<readonly [string, string]>,
  width: number,
  vectorIndex: number,
): Array<readonly [string, string]> {
  const result: Array<readonly [string, string]> = [];

  for (const [time, value] of changes) {
    const bit = vectorBitValue(value, width, vectorIndex);
    if (result.length === 0 || result[result.length - 1][1] !== bit) result.push([time, bit]);
  }
  return result;
}

/** Formats a binary value in the requested radix. Non-binary passes through. */
export function formatSignalValue(value: string, radix: SignalRadix): string {
  const normalized = value.toLowerCase();
  if (!/^[01]+$/.test(normalized)) return normalized;

  if (radix === 'binary') return normalized;
  if (radix === 'decimal') return BigInt(`0b${normalized}`).toString(10);

  if (radix === 'hex') {
    const width = Math.max(1, Math.ceil(normalized.length / 4));
    return `0x${BigInt(`0b${normalized}`).toString(16).toUpperCase().padStart(width, '0')}`;
  }

  // ASCII: byte-align, then map printable codes and dot the rest.
  const padded = normalized.padStart(Math.ceil(normalized.length / 8) * 8, '0');
  let ascii = '';
  for (let index = 0; index < padded.length; index += 8) {
    const code = Number.parseInt(padded.slice(index, index + 8), 2);
    ascii += code >= 32 && code <= 126 ? String.fromCharCode(code) : '.';
  }
  return `'${ascii}'`;
}

/** Verilog-style prefix used for the label drawn inside a bus segment. */
export function formatWaveformBusValue(value: string, radix: SignalRadix): string {
  const formatted = formatSignalValue(value, radix);
  if (radix === 'hex') return `h'${formatted.replace(/^0x/i, '')}`;
  if (radix === 'binary') return `b'${formatted}`;
  if (radix === 'decimal') return `d'${formatted}`;
  return formatted;
}

/**
 * Parses a user-typed search value into a binary string of exactly `width`
 * bits. Returns null when it cannot be represented — too wide, or not a number.
 */
export function normalizeSearchValue(value: string, width: number): string | null {
  const input = value.trim().toLowerCase().replace(/_/g, '');
  if (/^[xz]$/.test(input)) return input;

  let binary: string;
  try {
    if (/^0x[0-9a-f]+$/.test(input)) binary = BigInt(input).toString(2);
    else if (/^0b[01]+$/.test(input)) binary = input.slice(2);
    else if (/^[01]+$/.test(input)) binary = input;
    else if (/^\d+$/.test(input)) binary = BigInt(input).toString(2);
    else return null;
  } catch {
    return null;
  }

  if (binary.length > width) return null;
  return binary.padStart(width, '0');
}

export function transitionModeLabel(mode: string): string {
  if (mode === 'rising') return 'rising edge';
  if (mode === 'falling') return 'falling edge';
  if (mode === 'value') return 'matching value';
  return 'transition';
}

/** True when any bit is not a hard 0 or 1 — drives the "unknown" styling. */
export const hasUnknownBits = (value: string): boolean => /[^01]/.test(value.toLowerCase());
