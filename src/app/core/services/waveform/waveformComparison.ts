import type { VcdComparisonSummary, VcdSignal } from '../../domain/models/vcd';
import { qualifiedSignalPath } from '../../domain/models/vcd';
import type { WaveformComparisonRule } from '../../domain/models/waveform';

/**
 * Helpers for comparing a design against a reference dump.
 *
 * Ported from Edva_ui so a comparison workspace saved by either application
 * describes the same rules.
 */

/**
 * Pairs primary signals with reference signals.
 *
 * Exact qualified paths match first. Failing that, a path whose *top* scope
 * differs is accepted when exactly one candidate remains — the common case
 * being a rename of the testbench wrapper around an otherwise identical DUT.
 * An ambiguous suffix is left unmapped rather than guessed.
 */
export function autoMapSignals(
  primary: readonly VcdSignal[],
  reference: readonly VcdSignal[],
): Array<{ left: VcdSignal; right: VcdSignal }> {
  const exact = new Map(reference.map((signal) => [qualifiedSignalPath(signal), signal] as const));

  const suffixes = new Map<string, VcdSignal[]>();
  for (const signal of reference) {
    const suffix = withoutTopScope(qualifiedSignalPath(signal));
    suffixes.set(suffix, [...(suffixes.get(suffix) ?? []), signal]);
  }

  const used = new Set<number>();
  const pairs: Array<{ left: VcdSignal; right: VcdSignal }> = [];

  for (const left of primary) {
    let right = exact.get(qualifiedSignalPath(left));
    if (!right) {
      const candidates = suffixes.get(withoutTopScope(qualifiedSignalPath(left))) ?? [];
      if (candidates.length === 1) right = candidates[0];
    }
    // Widths must agree; comparing a 4-bit bus with a 32-bit one is never
    // what the engineer meant and would report mismatches on the padding.
    if (!right || used.has(right.id) || left.width !== right.width) continue;

    used.add(right.id);
    pairs.push({ left, right });
  }

  return pairs;
}

/** Value in effect at `time` within an already-fetched transition list. */
export function valueAtTransitions(
  transitions: readonly (readonly [string, string])[],
  time: bigint,
): string {
  let low = 0;
  let high = transitions.length;

  while (low < high) {
    const middle = (low + high) >>> 1;
    if (BigInt(transitions[middle][0]) <= time) low = middle + 1;
    else high = middle;
  }
  return low === 0 ? 'x' : transitions[low - 1][1];
}

export function aggregateComparisonSummaries(summaries: readonly VcdComparisonSummary[]) {
  return summaries.reduce(
    (total, summary) => ({
      analyzed: total.analyzed + 1,
      failing: total.failing + (BigInt(summary.mismatchTicks) > 0n ? 1 : 0),
      mismatchIntervals: total.mismatchIntervals + summary.mismatchIntervals,
      mismatchTicks: (BigInt(total.mismatchTicks) + BigInt(summary.mismatchTicks)).toString(),
      unknownTicks: (BigInt(total.unknownTicks) + BigInt(summary.unknownTicks)).toString(),
    }),
    {
      analyzed: 0,
      failing: 0,
      mismatchIntervals: 0,
      mismatchTicks: '0',
      unknownTicks: '0',
    },
  );
}

/** Portable JSON report for a comparison workspace. */
export function comparisonReport(
  primaryPath: string,
  referencePath: string | null,
  rules: readonly WaveformComparisonRule[],
  summaries: Readonly<Record<string, VcdComparisonSummary>>,
  generatedAt: string,
): string {
  return JSON.stringify(
    {
      kind: 'edva-waveform-comparison-report',
      version: 1,
      generatedAt,
      primaryPath,
      referencePath,
      totals: aggregateComparisonSummaries(Object.values(summaries)),
      comparisons: rules.map((rule) => ({
        ...rule,
        summary: summaries[rule.id] ?? null,
      })),
    },
    null,
    2,
  );
}

/** Share of compared ticks that mismatched, as a percentage string. */
export function mismatchPercent(summary: VcdComparisonSummary | undefined): string {
  if (!summary) return '—';

  const compared = BigInt(summary.comparedTicks);
  if (compared <= 0n) return '—';

  const scaled = (BigInt(summary.mismatchTicks) * 10_000n + compared / 2n) / compared;
  return `${scaled / 100n}.${(scaled % 100n).toString().padStart(2, '0')}%`;
}

/** Bit indices carrying the most mismatch time, most significant first. */
export function hotMismatchBits(summary: VcdComparisonSummary | undefined, limit = 4): string {
  if (!summary || summary.perBitMismatchTicks.length === 0) return '—';

  const ranked = summary.perBitMismatchTicks
    .map((ticks, index) => ({ index, ticks: BigInt(ticks) }))
    .filter((entry) => entry.ticks > 0n)
    .sort((left, right) => (right.ticks > left.ticks ? 1 : right.ticks < left.ticks ? -1 : 0))
    .slice(0, limit);

  if (ranked.length === 0) return '—';
  return ranked.map((entry) => `[${summary.perBitMismatchTicks.length - 1 - entry.index}]`).join(' ');
}

function withoutTopScope(path: string): string {
  const separator = path.indexOf('.');
  return separator < 0 ? path : path.slice(separator + 1);
}
