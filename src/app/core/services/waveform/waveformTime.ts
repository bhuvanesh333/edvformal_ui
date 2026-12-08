/**
 * Simulation-time arithmetic and formatting.
 *
 * All of it is `bigint`. A dump at femtosecond resolution running for a
 * millisecond exceeds 2^53 ticks, so `number` would silently lose precision in
 * the cursor readout and in every delta measurement.
 */

const FEMTOSECONDS_BY_UNIT: Readonly<Record<string, bigint>> = {
  s: 1_000_000_000_000_000n,
  ms: 1_000_000_000_000n,
  us: 1_000_000_000n,
  ns: 1_000_000n,
  ps: 1_000n,
  fs: 1n,
};

const TIMESCALE_PATTERN = /^(\d+)\s*(s|ms|us|ns|ps|fs)$/i;

/** `1200` ticks at `1ns` → `1200 ns`. */
export function formatSimulationTime(ticks: bigint, timescale = '1ns'): string {
  const parsed = TIMESCALE_PATTERN.exec(timescale.trim());
  if (!parsed) return `${ticks} ${timescale}`;
  return `${ticks * BigInt(parsed[1])} ${parsed[2]}`;
}

/**
 * Parses a typed time into ticks, accepting an explicit unit (`120ns`) or bare
 * digits in the file's own timescale. `rounded` reports that the value did not
 * land exactly on a tick, so the caller can say so rather than silently moving
 * the cursor somewhere the user did not ask for.
 */
export function parseSimulationTime(
  value: string,
  timescale = '1ns',
): { ticks: bigint; rounded: boolean } | null {
  const input = /^(\d+)(?:\.(\d+))?\s*(s|ms|us|ns|ps|fs)?$/i.exec(value.trim());
  const scale = TIMESCALE_PATTERN.exec(timescale.trim());
  if (!input || !scale) return null;

  const unit = (input[3] ?? scale[2]).toLowerCase();
  const fraction = input[2] ?? '';
  const denominator = 10n ** BigInt(fraction.length);
  const amount = BigInt(`${input[1]}${fraction}`);
  const tickSize = BigInt(scale[1]) * FEMTOSECONDS_BY_UNIT[scale[2].toLowerCase()];
  const absolute = amount * FEMTOSECONDS_BY_UNIT[unit];
  const divisor = denominator * tickSize;

  return {
    ticks: (absolute + divisor / 2n) / divisor,
    rounded: absolute % divisor !== 0n,
  };
}

/**
 * A round tick interval giving roughly `targetTicks` gridlines.
 *
 * Snaps to 1, 2, 5 or 10 times a power of ten so the ruler reads in human
 * numbers instead of arbitrary ones like 37.
 */
export function niceTimeStep(duration: bigint, targetTicks: number): bigint {
  const rough = maxBigInt(1n, duration / BigInt(Math.max(1, targetTicks)));
  const magnitude = 10n ** BigInt(Math.max(0, rough.toString().length - 1));

  for (const multiple of [1n, 2n, 5n, 10n]) {
    const candidate = magnitude * multiple;
    if (candidate >= rough) return candidate;
  }
  return magnitude * 10n;
}

export function ceilToStep(value: bigint, step: bigint): bigint {
  if (step <= 0n) return value;
  return ((value + step - 1n) / step) * step;
}

/**
 * Frequency of a period expressed in ticks, e.g. a marker delta.
 *
 * Scales into GHz…pHz using integer arithmetic only, so a femtosecond-resolution
 * delta does not lose its low digits to a float.
 */
export function formatFrequency(deltaTicks: bigint, timescale = '1ns'): string {
  const parsed = TIMESCALE_PATTERN.exec(timescale.trim());
  if (!parsed) return '—';

  const periodFemtoseconds = deltaTicks * BigInt(parsed[1]) * FEMTOSECONDS_BY_UNIT[parsed[2].toLowerCase()];
  if (periodFemtoseconds <= 0n) return '—';

  const hertzNumerator = 1_000_000_000_000_000n;
  const units: ReadonlyArray<readonly [string, bigint]> = [
    ['GHz', 1_000_000_000n],
    ['MHz', 1_000_000n],
    ['kHz', 1_000n],
    ['Hz', 1n],
  ];
  const subHertz: ReadonlyArray<readonly [string, bigint]> = [
    ['mHz', 1_000n],
    ['µHz', 1_000_000n],
    ['nHz', 1_000_000_000n],
    ['pHz', 1_000_000_000_000n],
  ];

  for (const [label, unitHertz] of units) {
    if (hertzNumerator >= periodFemtoseconds * unitHertz) {
      return formatScaledFrequency(hertzNumerator, periodFemtoseconds * unitHertz, label);
    }
  }
  for (const [label, unitsPerHertz] of subHertz) {
    const numerator = hertzNumerator * unitsPerHertz;
    if (numerator >= periodFemtoseconds || label === 'pHz') {
      return formatScaledFrequency(numerator, periodFemtoseconds, label);
    }
  }
  return '—';
}

function formatScaledFrequency(numerator: bigint, denominator: bigint, unit: string): string {
  const scaled = (numerator * 1_000n + denominator / 2n) / denominator;
  return `${scaled / 1_000n}.${(scaled % 1_000n).toString().padStart(3, '0')} ${unit}`;
}

export function maxBigInt(left: bigint, right: bigint): bigint {
  return left > right ? left : right;
}

export function minBigInt(left: bigint, right: bigint): bigint {
  return left < right ? left : right;
}

export function clampBigInt(value: bigint, low: bigint, high: bigint): bigint {
  if (value < low) return low;
  if (value > high) return high;
  return value;
}

/** Keeps a viewport inside the session and never lets it collapse to zero. */
export function boundViewport(
  start: bigint,
  end: bigint,
  minTime: bigint,
  maxTime: bigint,
): { start: bigint; end: bigint } {
  const span = maxBigInt(1n, end - start);
  let low = start;
  let high = low + span;

  if (low < minTime) {
    low = minTime;
    high = low + span;
  }
  if (high > maxTime) {
    high = maxTime;
    low = maxBigInt(minTime, high - span);
  }
  return { start: low, end: maxBigInt(low + 1n, high) };
}
