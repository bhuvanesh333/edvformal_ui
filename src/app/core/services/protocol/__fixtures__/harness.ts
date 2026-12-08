import type {
  ProtocolMappingFile,
  ProtocolParameterSpec,
  ProtocolParameterValue,
  ProtocolRuleSpec,
  ProtocolSchema,
  ProtocolSignalBinding,
  ProtocolSignalSpec,
} from '../../../domain/models/protocol';
import type { ProtocolTraceMap } from '../protocolAnalysis';

/**
 * Test harness: a clocked waveform written one value per cycle.
 *
 * The clock rises at `10·(n+1)`; every other signal changes at the preceding
 * falling edge, so the value written for cycle *n* is the value sampled at that
 * cycle's active edge — the same setup relationship real RTL has.
 */
export type Waves = Readonly<Record<string, readonly string[]>>;

export const riseTime = (cycle: number): string => String(10 * (cycle + 1));

export function scalar(key: string, extra: Partial<ProtocolSignalSpec> = {}): ProtocolSignalSpec {
  return {
    key,
    label: key,
    role: 'control',
    required: true,
    type: 'scalar',
    width: 1,
    activeLevel: 'high',
    polarityConfigurable: true,
    ...extra,
  };
}

export function vector(
  key: string,
  width: number,
  extra: Partial<ProtocolSignalSpec> = {},
): ProtocolSignalSpec {
  return {
    key,
    label: key,
    role: 'payload',
    required: true,
    type: 'vector',
    width,
    polarityConfigurable: false,
    ...extra,
  };
}

export function schemaOf(
  signals: readonly ProtocolSignalSpec[],
  rules: readonly ProtocolRuleSpec[],
  parameters: readonly ProtocolParameterSpec[] = [],
  timing: readonly ProtocolParameterSpec[] = [],
): ProtocolSchema {
  return {
    kind: 'edva-protocol-schema',
    schemaVersion: 1,
    name: 'Test Protocol',
    version: '1.0.0',
    signals: [scalar('clk', { role: 'clock' }), ...signals],
    parameters: [...parameters],
    timing: [...timing],
    rules: [...rules],
  };
}

export interface Fixture {
  mapping: ProtocolMappingFile;
  traces: ProtocolTraceMap;
}

export function fixture(
  schema: ProtocolSchema,
  waves: Waves,
  values: Readonly<Record<string, ProtocolParameterValue>> = {},
): Fixture {
  const keys = Object.keys(waves);
  const cycles = Math.max(0, ...keys.map((key) => waves[key].length));
  const traces: Record<string, [string, string][]> = {};
  const signals: Record<string, ProtocolSignalBinding> = {};

  const clockSpec = schema.signals.find((signal) => signal.role === 'clock');
  if (clockSpec) {
    const clockTrace: [string, string][] = [['0', '0']];
    for (let cycle = 0; cycle < cycles; cycle += 1) {
      clockTrace.push([riseTime(cycle), '1'], [String(Number(riseTime(cycle)) + 5), '0']);
    }
    traces['0'] = clockTrace;
    signals[clockSpec.key] = {
      signalId: 0,
      path: `top.${clockSpec.key}`,
      activeLevel: clockSpec.activeLevel ?? 'high',
      width: 1,
    };
  }

  keys.forEach((key, index) => {
    const id = index + 1;
    const written = waves[key];
    const width = Math.max(1, ...written.map((value) => value.length));
    const trace: [string, string][] = [];
    let previous: string | null = null;
    written.forEach((value, cycle) => {
      if (value === previous) return;
      trace.push([String(Math.max(0, Number(riseTime(cycle)) - 5)), value]);
      previous = value;
    });
    traces[String(id)] = trace;
    const spec = schema.signals.find((signal) => signal.key === key);
    signals[key] = {
      signalId: id,
      path: `top.${key}`,
      activeLevel: spec?.activeLevel ?? 'high',
      width,
    };
  });

  const parameterKeys = new Set((schema.parameters ?? []).map((spec) => spec.key));
  const parameters: Record<string, ProtocolParameterValue> = {};
  const timing: Record<string, ProtocolParameterValue> = {};
  for (const [key, value] of Object.entries(values)) {
    if (parameterKeys.has(key)) parameters[key] = value;
    else timing[key] = value;
  }

  return {
    traces,
    mapping: {
      kind: 'edva-protocol-mapping',
      version: 1,
      savedAt: '2026-01-01T00:00:00.000Z',
      sourceKey: 'test.vcd',
      protocol: schema,
      parameters,
      timing,
      signals,
    },
  };
}

export const cyclesParameter = (key: string, fallback = 1): ProtocolParameterSpec => ({
  key,
  label: key,
  type: 'integer',
  required: true,
  default: fallback,
  min: 0,
  max: 4096,
  unit: 'cycles',
});

export const enumParameter = (key: string, options: string[]): ProtocolParameterSpec => ({
  key,
  label: key,
  type: 'enum',
  required: true,
  default: options[0],
  options,
});
