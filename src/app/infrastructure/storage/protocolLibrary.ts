import type { ProtocolMappingFile, ProtocolSchema, ProtocolSchemaIdentity } from '@core/domain/models';
import { sameSchemaIdentity } from '@core/domain/models';
import { parseProtocolMappingFile, validateProtocolSchema } from '@core/services/protocol';
import { PreferencesStorage } from './PreferencesStorage';

const storage = new PreferencesStorage('protocol');

const LIBRARY_KEY = 'library';
const MAPPING_PREFIX = 'mapping:';

/**
 * The reusable protocol library and the per-dump mappings.
 *
 * Edva_ui wrote both under the project's `Resources/Waveforms/Protocols`
 * directory through Electron's filesystem bridge. In the browser there is no
 * project directory, so they live in namespaced local storage instead — and
 * everything is re-validated on read, because a schema that survived an app
 * upgrade half-formed would drive the analyzer with rules that check nothing.
 */
export function loadProtocolLibrary(): ProtocolSchema[] {
  const value = storage.read<unknown>(LIBRARY_KEY, []);
  if (!Array.isArray(value)) return [];
  return value.flatMap((entry) => {
    const result = validateProtocolSchema(entry);
    return result.ok ? [result.schema] : [];
  });
}

export function saveProtocolLibrary(schemas: readonly ProtocolSchema[]): void {
  storage.write(LIBRARY_KEY, schemas);
}

/** Adds or replaces one schema, keyed by name + version. */
export function upsertProtocolSchema(schema: ProtocolSchema): ProtocolSchema[] {
  const next = [...loadProtocolLibrary().filter((entry) => !sameSchemaIdentity(entry, schema)), schema];
  saveProtocolLibrary(next);
  return next;
}

export function removeProtocolSchema(identity: ProtocolSchemaIdentity): ProtocolSchema[] {
  const next = loadProtocolLibrary().filter((entry) => !sameSchemaIdentity(entry, identity));
  saveProtocolLibrary(next);
  return next;
}

export function loadProtocolMapping(sourceKey: string): ProtocolMappingFile | null {
  const value = storage.read<unknown>(`${MAPPING_PREFIX}${sourceKey}`, null);
  if (value === null) return null;
  return parseProtocolMappingFile(JSON.stringify(value));
}

export function saveProtocolMapping(sourceKey: string, mapping: ProtocolMappingFile): void {
  storage.write(`${MAPPING_PREFIX}${sourceKey}`, mapping);
}

export function clearProtocolMapping(sourceKey: string): void {
  storage.remove(`${MAPPING_PREFIX}${sourceKey}`);
}
