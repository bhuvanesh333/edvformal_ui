import type { VcdSignal } from '../../domain/models/vcd';
import { qualifiedSignalPath } from '../../domain/models/vcd';
import type { ProtocolSchema, ProtocolSignalBinding } from '../../domain/models/protocol';

/**
 * Abbreviations RTL uses for the words protocol schemas spell out. Without
 * these, auto-map misses the most common names in real designs — almost nobody
 * writes a clock called `clock`.
 */
const NAME_ALIASES: Readonly<Record<string, readonly string[]>> = {
  clock: ['clk'],
  reset: ['rst', 'rstn', 'resetn', 'nreset'],
  request: ['req'],
  grant: ['gnt', 'grnt'],
  acknowledge: ['ack'],
  valid: ['vld'],
  ready: ['rdy'],
  address: ['addr', 'adr'],
  data: ['dat'],
  enable: ['en'],
  write: ['wr'],
  read: ['rd'],
};

/**
 * Loose name match for auto-mapping: a signal matches when its leaf name or its
 * path ends with the logical key or a known abbreviation of it, ignoring
 * separators. "reset" finds `reset_n` and `rst_n`; "clock" finds `clk`.
 */
export function nameMatchScore(path: string, name: string, key: string): number {
  const normalise = (value: string) => value.toLowerCase().replace(/[^a-z0-9]/g, '');
  const target = normalise(key);
  const targets = [target, ...(NAME_ALIASES[target] ?? [])];
  const leaf = normalise(name);
  const full = normalise(path);
  let score = 0;
  for (const candidate of targets) {
    if (leaf === candidate) score = Math.max(score, 100);
    else if (leaf.endsWith(candidate) || full.endsWith(candidate)) score = Math.max(score, 80);
    else if (leaf.includes(candidate)) score = Math.max(score, 50);
  }
  return score;
}

export interface ProtocolAutoMapResult {
  bindings: Record<string, ProtocolSignalBinding>;
  matched: number;
  /** Roles with a tie at the top score, deliberately left unmapped. */
  ambiguous: number;
}

/**
 * Best-guess mapping by name, so a conventional design maps in one click.
 *
 * A tie at the top score is left unmapped rather than resolved arbitrarily: a
 * silently wrong binding produces a plausible-looking analysis of the wrong
 * signal, which is worse than an obviously incomplete mapping.
 */
export function autoMapProtocolSignals(
  schema: ProtocolSchema,
  signals: readonly VcdSignal[],
  current: Readonly<Record<string, ProtocolSignalBinding>>,
): ProtocolAutoMapResult {
  const options = [...signals]
    .map((signal) => ({ signal, path: qualifiedSignalPath(signal) }))
    .sort((left, right) => left.path.localeCompare(right.path));
  const next: Record<string, ProtocolSignalBinding> = { ...current };
  const used = new Set(
    Object.values(current).flatMap((binding) => (binding.signalId === null ? [] : [binding.signalId])),
  );
  let matched = 0;
  let ambiguous = 0;

  for (const spec of schema.signals) {
    if ((next[spec.key]?.signalId ?? null) !== null) continue;
    const expected = typeof spec.width === 'number' ? spec.width : null;
    const ranked = options
      .filter(({ signal }) => !used.has(signal.id) && (expected === null || signal.width === expected))
      .map((option) => ({
        option,
        score: nameMatchScore(option.path, option.signal.name, spec.key),
      }))
      .filter((candidate) => candidate.score > 0)
      .sort((left, right) => right.score - left.score);
    if (!ranked.length) continue;
    if (ranked[1]?.score === ranked[0].score) {
      ambiguous += 1;
      continue;
    }
    const found = ranked[0].option;
    matched += 1;
    used.add(found.signal.id);
    next[spec.key] = {
      ...next[spec.key],
      signalId: found.signal.id,
      path: found.path,
      activeLevel: next[spec.key]?.activeLevel ?? spec.activeLevel ?? 'high',
      width: typeof spec.width === 'number' ? spec.width : found.signal.width,
    };
  }

  return { bindings: next, matched, ambiguous };
}

/** Signal options for a mapping selector, width-compatible entries first. */
export function rankedSignalOptions(
  signals: readonly VcdSignal[],
  expectedWidth: number | null,
  query: string,
): { signal: VcdSignal; path: string }[] {
  const needle = query.trim().toLocaleLowerCase();
  return [...signals]
    .map((signal) => ({ signal, path: qualifiedSignalPath(signal) }))
    .filter(({ path }) => !needle || path.toLocaleLowerCase().includes(needle))
    .sort((left, right) => {
      const leftCompatible = expectedWidth === null || left.signal.width === expectedWidth ? 0 : 1;
      const rightCompatible = expectedWidth === null || right.signal.width === expectedWidth ? 0 : 1;
      return leftCompatible - rightCompatible || left.path.localeCompare(right.path);
    });
}
