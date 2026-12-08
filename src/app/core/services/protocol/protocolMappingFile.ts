import type { VcdSignal } from '../../domain/models/vcd';
import { qualifiedSignalPath } from '../../domain/models/vcd';
import type { ProtocolMappingFile } from '../../domain/models/protocol';
import { validateProtocolSchema } from './protocolSchema';

/**
 * Reads a saved mapping file, rejecting anything whose embedded schema no
 * longer validates. A mapping that keeps a broken schema would drive the
 * analyzer with rules nothing checked.
 */
export function parseProtocolMappingFile(text: string): ProtocolMappingFile | null {
  let value: unknown;
  try {
    value = JSON.parse(text);
  } catch {
    return null;
  }
  if (!value || typeof value !== 'object') return null;
  const mapping = value as Record<string, unknown>;
  if (
    mapping['kind'] !== 'edva-protocol-mapping' ||
    mapping['version'] !== 1 ||
    typeof mapping['savedAt'] !== 'string' ||
    typeof mapping['sourceKey'] !== 'string' ||
    !mapping['signals'] ||
    typeof mapping['signals'] !== 'object' ||
    !mapping['parameters'] ||
    typeof mapping['parameters'] !== 'object' ||
    !mapping['timing'] ||
    typeof mapping['timing'] !== 'object'
  ) {
    return null;
  }
  const schema = validateProtocolSchema(mapping['protocol']);
  if (!schema.ok) return null;
  return { ...(value as ProtocolMappingFile), protocol: schema.schema };
}

/**
 * Rebinds durable paths to this VCD's current ids.
 *
 * Signal ids are assigned per parse and are not stable across captures, so the
 * saved path is the identity; a path that no longer exists comes back unmapped
 * rather than silently pointing at whatever now holds that id.
 */
export function resolveProtocolMapping(
  mapping: ProtocolMappingFile | null,
  signals: readonly VcdSignal[],
): ProtocolMappingFile | null {
  if (!mapping) return null;
  const byPath = new Map(signals.map((signal) => [qualifiedSignalPath(signal), signal] as const));
  const bindings = Object.fromEntries(
    mapping.protocol.signals.map((spec) => {
      const stored = mapping.signals[spec.key];
      const signal = stored?.path ? byPath.get(stored.path) : undefined;
      return [
        spec.key,
        {
          ...stored,
          signalId: signal?.id ?? null,
          path: stored?.path ?? '',
          activeLevel: stored?.activeLevel ?? spec.activeLevel ?? 'high',
          width: stored?.width ?? (typeof spec.width === 'number' ? spec.width : spec.width.default),
        },
      ];
    }),
  );
  return { ...mapping, signals: bindings };
}

/** Signal ids a mapping actually binds, for a `trace()` request. */
export function mappedSignalIds(mapping: ProtocolMappingFile): number[] {
  return [
    ...new Set(
      Object.values(mapping.signals).flatMap((binding) =>
        binding.signalId === null ? [] : [binding.signalId],
      ),
    ),
  ];
}
