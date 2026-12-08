import { describe, expect, it } from 'vitest';
import type { VcdSignal } from '../../domain/models/vcd';
import type { ProtocolMappingFile, ProtocolSchema } from '../../domain/models/protocol';
import { defaultParameterValues, defaultSignalBindings } from '../../domain/models/protocol';
import { REQUEST_GRANT_PROTOCOL } from './builtInProtocols';
import { parseProtocolSchema, validateProtocolMapping, validateProtocolSchema } from './protocolSchema';
import { mappedSignalIds, parseProtocolMappingFile, resolveProtocolMapping } from './protocolMappingFile';
import { autoMapProtocolSignals, nameMatchScore, rankedSignalOptions } from './protocolAutoMap';

const baseSchema = (): Record<string, unknown> => ({
  kind: 'edva-protocol-schema',
  schemaVersion: 1,
  name: 'Handshake',
  version: '1.0.0',
  signals: [
    { key: 'clock', role: 'clock', type: 'scalar', width: 1 },
    { key: 'req', role: 'request', type: 'scalar', width: 1 },
  ],
});

const errorsFor = (value: unknown): string[] => {
  const result = validateProtocolSchema(value);
  return result.ok ? [] : result.errors;
};

const signal = (id: number, name: string, width = 1, scope = 'top'): VcdSignal => ({
  id,
  name,
  scope,
  width,
  type: 'wire',
});

describe('validateProtocolSchema', () => {
  it('accepts the built-in protocol after a JSON round trip', () => {
    const result = parseProtocolSchema(JSON.stringify(REQUEST_GRANT_PROTOCOL));

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.schema.name).toBe('Request-Grant-Valid');
    expect(result.schema.signals).toHaveLength(REQUEST_GRANT_PROTOCOL.signals.length);
    expect(result.schema.rules).toHaveLength(REQUEST_GRANT_PROTOCOL.rules?.length ?? 0);
    expect(result.warnings).toEqual([]);
  });

  /**
   * The library, the download/re-import round trip and the in-app JSON editor
   * all feed a validated schema back through the validator, so validation has
   * to be a fixed point — filling in a default must not create a document the
   * next pass rejects.
   */
  it('is idempotent: a validated schema re-validates unchanged', () => {
    const first = validateProtocolSchema(REQUEST_GRANT_PROTOCOL);
    expect(first.ok).toBe(true);
    if (!first.ok) return;

    const second = parseProtocolSchema(JSON.stringify(first.schema));
    expect(second.ok).toBe(true);
    if (!second.ok) return;
    expect(second.schema).toEqual(first.schema);

    const third = parseProtocolSchema(JSON.stringify(second.schema));
    expect(third.ok).toBe(true);
  });

  it('drops the defaulted minimum when a parameter owns it', () => {
    const result = validateProtocolSchema({
      ...baseSchema(),
      signals: [
        { key: 'clock', role: 'clock', type: 'scalar' },
        { key: 'req', role: 'request', type: 'scalar' },
        { key: 'gnt', role: 'grant', type: 'scalar' },
      ],
      timing: [
        { key: 'minLatency', type: 'integer' },
        { key: 'maxLatency', type: 'integer' },
      ],
      rules: [
        {
          id: 'r',
          description: 'x',
          severity: 'error',
          check: {
            kind: 'response-window',
            trigger: 'req',
            response: 'gnt',
            minimumCyclesParameter: 'minLatency',
            maximumCyclesParameter: 'maxLatency',
          },
        },
      ],
    });

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    const check = result.schema.rules?.[0].check;
    expect(check?.kind === 'response-window' && check.minimumCycles).toBeUndefined();
    expect(check?.kind === 'response-window' && check.minimumCyclesParameter).toBe('minLatency');
  });

  it('keeps a literal minimum when no parameter owns it', () => {
    const result = validateProtocolSchema({
      ...baseSchema(),
      signals: [
        { key: 'clock', role: 'clock', type: 'scalar' },
        { key: 'req', role: 'request', type: 'scalar' },
        { key: 'gnt', role: 'grant', type: 'scalar' },
      ],
      rules: [
        {
          id: 'r',
          description: 'x',
          severity: 'error',
          check: {
            kind: 'response-window',
            trigger: 'req',
            response: 'gnt',
            maximumCycles: 4,
          },
        },
      ],
    });

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    const check = result.schema.rules?.[0].check;
    expect(check?.kind === 'response-window' && check.minimumCycles).toBe(0);
  });

  it('reports invalid JSON rather than throwing', () => {
    const result = parseProtocolSchema('{ not json');

    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.errors[0]).toContain('Not valid JSON');
  });

  it('requires the document envelope', () => {
    expect(errorsFor(42)).toEqual(['The schema must be a JSON object.']);
    expect(errorsFor({ ...baseSchema(), kind: 'other' })).toContain('"kind" must be "edva-protocol-schema".');
    expect(errorsFor({ ...baseSchema(), schemaVersion: 2 })).toContain('"schemaVersion" must be 1.');
    expect(errorsFor({ ...baseSchema(), name: '  ' })).toContain('"name" is required.');
    expect(errorsFor({ ...baseSchema(), version: undefined })).toContain('"version" is required.');
    expect(errorsFor({ ...baseSchema(), signals: [] })).toContain('"signals" must be a non-empty array.');
  });

  it('rejects malformed signals', () => {
    const withSignal = (entry: unknown) => errorsFor({ ...baseSchema(), signals: [entry] });

    expect(withSignal({ key: '1bad', role: 'clock', type: 'scalar' })[0]).toContain('key must start with');
    expect(withSignal({ key: 'a', role: 'nope', type: 'scalar' })[0]).toContain('role is not supported');
    expect(withSignal({ key: 'a', role: 'payload', type: 'bus' })[0]).toContain(
      'must be "scalar" or "vector"',
    );
    expect(withSignal({ key: 'a', role: 'payload', type: 'scalar', width: 4 })[0]).toContain(
      'is scalar, so its width must be 1',
    );
    expect(withSignal({ key: 'a', role: 'clock', type: 'vector', width: 4 })[0]).toContain(
      'must be one bit wide',
    );
    expect(
      withSignal({
        key: 'a',
        role: 'request',
        type: 'scalar',
        activeLevel: 'up',
      })[0],
    ).toContain('activeLevel must be');
    expect(
      errorsFor({
        ...baseSchema(),
        signals: [
          { key: 'a', role: 'request', type: 'scalar' },
          { key: 'a', role: 'grant', type: 'scalar' },
        ],
      })[0],
    ).toContain('is used more than once');
  });

  it('validates a width range', () => {
    const withWidth = (width: unknown) =>
      errorsFor({
        ...baseSchema(),
        signals: [{ key: 'd', role: 'payload', type: 'vector', width }],
      });

    expect(withWidth(0)[0]).toContain('whole number of at least 1');
    expect(withWidth({ min: 1 })[0]).toContain('needs min, max and default');
    expect(withWidth({ min: 4, max: 2, default: 3 })[0]).toContain('min must be at least 1');
    expect(withWidth({ min: 1, max: 8, default: 9 })[0]).toContain('default must sit between min and max');
    expect(
      errorsFor({
        ...baseSchema(),
        signals: [
          {
            key: 'd',
            role: 'payload',
            type: 'vector',
            width: { min: 1, max: 8, default: 4 },
          },
        ],
      }),
    ).toEqual([]);
  });

  it('warns about legal but probably unintended schemas', () => {
    const result = validateProtocolSchema({
      ...baseSchema(),
      signals: [{ key: 'req', role: 'request', type: 'scalar', required: false }],
      rules: [
        {
          id: 'r1',
          description: 'Something.',
          severity: 'warning',
          appliesTo: ['req', 'ghost'],
        },
      ],
    });

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.warnings).toEqual([
      'No clock signal is declared; cycle-based rules cannot be checked.',
      'Every signal is optional, so an empty mapping will validate.',
      'rules[0] refers to unknown signal "ghost".',
    ]);
  });

  it('validates parameters and timing', () => {
    const withParameters = (parameters: unknown) => errorsFor({ ...baseSchema(), parameters });

    expect(withParameters({})[0]).toContain('"parameters" must be an array');
    expect(withParameters([{ key: 'p', type: 'enum' }])[0]).toContain('needs a non-empty "options" array');
    expect(withParameters([{ key: 'p', type: 'enum', options: ['a'], default: 'b' }])[0]).toContain(
      'default must be one of its options',
    );
    expect(withParameters([{ key: 'p', type: 'boolean', default: 3 }])[0]).toContain(
      'default must be true or false',
    );
    expect(withParameters([{ key: 'p', type: 'integer', min: 5, max: 1 }])[0]).toContain(
      'min is greater than its max',
    );
    expect(withParameters([{ key: 'p', type: 'integer', min: 1, max: 4, default: 9 }])[0]).toContain(
      'outside its own min/max',
    );
    expect(withParameters([{ key: 'p', type: 'nope' }])[0]).toContain('type must be one of');
    expect(
      errorsFor({
        ...baseSchema(),
        parameters: [{ key: 'shared', type: 'integer' }],
        timing: [{ key: 'shared', type: 'integer' }],
      }),
    ).toContain('A key is used by both a parameter and a timing entry.');
  });

  it('validates rule metadata', () => {
    const withRule = (rule: unknown) => errorsFor({ ...baseSchema(), rules: [rule] });

    expect(withRule({ description: 'x', severity: 'error' })[0]).toContain('id is required');
    expect(withRule({ id: 'r', severity: 'error' })[0]).toContain('description is required');
    expect(withRule({ id: 'r', description: 'x', severity: 'critical' })[0]).toContain(
      'severity must be error, warning or info',
    );
    expect(
      errorsFor({
        ...baseSchema(),
        rules: [
          { id: 'r', description: 'x', severity: 'error' },
          { id: 'r', description: 'y', severity: 'error' },
        ],
      })[0],
    ).toContain('is used more than once');
    expect(errorsFor({ ...baseSchema(), rules: {} })).toContain('"rules" must be an array when present.');
  });

  it('validates a response-window check', () => {
    const withCheck = (check: unknown) =>
      errorsFor({
        ...baseSchema(),
        signals: [
          { key: 'clock', role: 'clock', type: 'scalar' },
          { key: 'req', role: 'request', type: 'scalar' },
          { key: 'gnt', role: 'grant', type: 'scalar' },
        ],
        parameters: [{ key: 'mode', type: 'enum', options: ['a', 'b'] }],
        timing: [{ key: 'maxLatency', type: 'integer' }],
        rules: [{ id: 'r', description: 'x', severity: 'error', check }],
      });

    expect(
      withCheck({
        kind: 'response-window',
        trigger: 'req',
        response: 'gnt',
      })[0],
    ).toContain('needs maximumCycles or maximumCyclesParameter');
    expect(
      withCheck({
        kind: 'response-window',
        trigger: 'req',
        response: 'gnt',
        maximumCycles: 4,
        maximumCyclesParameter: 'maxLatency',
      })[0],
    ).toContain('cannot use both maximumCycles and maximumCyclesParameter');
    expect(
      withCheck({
        kind: 'response-window',
        trigger: 'req',
        response: 'gnt',
        maximumCycles: -1,
      }).join(' '),
    ).toContain('maximumCycles must be a non-negative whole number');
    expect(
      withCheck({
        kind: 'response-window',
        trigger: 'req',
        response: 'ghost',
        maximumCycles: 4,
      })[0],
    ).toContain('response must name a declared signal');
    expect(
      withCheck({
        kind: 'response-window',
        trigger: 'req',
        response: 'gnt',
        maximumCycles: 4,
        triggerId: 'req',
      })[0],
    ).toContain('triggerId and responseId must be provided together');
    expect(
      withCheck({
        kind: 'response-window',
        trigger: 'req',
        response: 'gnt',
        maximumCycles: 4,
        captures: [{ signal: 'gnt', at: 'later' }],
      })[0],
    ).toContain('at must be trigger or response');
    expect(
      withCheck({
        kind: 'response-window',
        trigger: 'req',
        response: 'gnt',
        maximumCycles: 4,
        cancelModeParameter: 'ghost',
      })[0],
    ).toContain('cancelModeParameter must name a declared parameter');
    expect(
      withCheck({
        kind: 'response-window',
        trigger: 'req',
        response: 'gnt',
        maximumCyclesParameter: 'maxLatency',
        cancel: 'req',
        cancelModeParameter: 'mode',
        captures: [{ signal: 'gnt', at: 'response', format: 'hex' }],
      }),
    ).toEqual([]);
  });

  it('validates a payload-window check', () => {
    const withCheck = (check: unknown) =>
      errorsFor({
        ...baseSchema(),
        signals: [
          { key: 'clock', role: 'clock', type: 'scalar' },
          { key: 'start', role: 'request', type: 'scalar' },
          { key: 'done', role: 'grant', type: 'scalar' },
          { key: 'data', role: 'payload', type: 'vector', width: 8 },
        ],
        rules: [{ id: 'r', description: 'x', severity: 'error', check }],
      });

    const good = {
      kind: 'payload-window',
      trigger: 'start',
      signal: 'data',
      validFrom: { signal: 'start', edge: 'rise' },
      validUntil: { signal: 'done', edge: 'rise' },
      sampleAt: { signal: 'done', edge: 'rise' },
    };

    expect(withCheck(good)).toEqual([]);
    expect(withCheck({ ...good, validFrom: { signal: 'start', edge: 'up' } })[0]).toContain(
      'edge must be rise or fall',
    );
    expect(
      withCheck({
        ...good,
        sampleAt: { signal: 'done', edge: 'rise', offsetCycles: -1 },
      })[0],
    ).toContain('offsetCycles must be a non-negative whole number');
    expect(withCheck({ ...good, stability: 'always' })[0]).toContain('stability must be sample or window');
    expect(withCheck({ ...good, format: 'octal' })[0]).toContain('format must be hex, decimal, binary');
    expect(withCheck({ ...good, qualifierScope: 'window' })[0]).toContain(
      'qualifierScope requires qualifier',
    );
    expect(withCheck({ ...good, maximumOutstanding: 0 }).join(' ')).toContain(
      'maximumOutstanding must be a positive whole number',
    );
  });

  it('validates the remaining check kinds', () => {
    const withCheck = (check: unknown) =>
      errorsFor({
        ...baseSchema(),
        signals: [
          { key: 'clock', role: 'clock', type: 'scalar' },
          { key: 'req', role: 'request', type: 'scalar' },
          { key: 'gnt', role: 'grant', type: 'scalar' },
          { key: 'a', role: 'payload', type: 'vector', width: 4 },
          { key: 'r', role: 'payload', type: 'vector', width: 5 },
        ],
        timing: [{ key: 'pulse', type: 'integer' }],
        rules: [{ id: 'rule', description: 'x', severity: 'error', check }],
      });

    expect(withCheck({ kind: 'invented' })[0]).toContain('check.kind is not supported');
    expect(withCheck({ kind: 'requires-active', signal: 'gnt', requires: 'req' })).toEqual([]);
    expect(
      withCheck({
        kind: 'minimum-active',
        signal: 'gnt',
        cyclesParameter: 'ghost',
      })[0],
    ).toContain('cyclesParameter must name a declared parameter');
    expect(
      withCheck({
        kind: 'minimum-active',
        signal: 'gnt',
        cyclesParameter: 'pulse',
      }),
    ).toEqual([]);
    expect(
      withCheck({
        kind: 'stable-window',
        trigger: 'req',
        response: 'gnt',
        signals: [],
      })[0],
    ).toContain('must be a non-empty list of declared signals');
    expect(
      withCheck({
        kind: 'value-operation',
        trigger: 'req',
        response: 'gnt',
        inputs: ['a'],
        output: 'r',
        operation: 'multiply',
      })[0],
    ).toContain('operation must be add, subtract, or equal');
    expect(withCheck({ kind: 'known-values', signals: ['ghost'] })[0]).toContain(
      'must be a non-empty list of declared signals',
    );
    expect(withCheck({ kind: 'width-relation', base: 'a', related: [] })[0]).toContain(
      'related must be a non-empty array',
    );
    expect(
      withCheck({
        kind: 'width-relation',
        base: 'a',
        related: [{ signal: 'r', offset: 1.5 }],
      })[0],
    ).toContain('offset must be a whole number');
    expect(
      withCheck({
        kind: 'width-relation',
        base: 'a',
        related: [{ signal: 'r', offset: 1 }],
      }),
    ).toEqual([]);
  });

  it('requires enabledWhen to name a declared parameter', () => {
    const errors = errorsFor({
      ...baseSchema(),
      parameters: [{ key: 'flag', type: 'boolean' }],
      rules: [
        {
          id: 'r',
          description: 'x',
          severity: 'error',
          enabledWhen: { parameter: 'ghost', equals: true },
        },
        {
          id: 's',
          description: 'x',
          severity: 'error',
          enabledWhen: { parameter: 'flag', equals: {} },
        },
      ],
    });

    expect(errors[0]).toContain('enabledWhen.parameter must name a declared parameter');
    expect(errors[1]).toContain('enabledWhen.equals must be a string, number, or boolean');
  });
});

describe('validateProtocolMapping', () => {
  const schema = REQUEST_GRANT_PROTOCOL;

  const vcdSignals = [
    signal(1, 'clk'),
    signal(2, 'rst_n'),
    signal(3, 'req'),
    signal(4, 'operand_a', 8),
    signal(5, 'operand_b', 8),
    signal(6, 'gnt'),
    signal(7, 'valid'),
    signal(8, 'result', 9),
  ];
  const byId = new Map(vcdSignals.map((entry) => [entry.id, entry] as const));

  const completeBindings = () => ({
    clock: {
      signalId: 1,
      path: 'top.clk',
      activeLevel: 'high' as const,
      width: 1,
    },
    reset: {
      signalId: 2,
      path: 'top.rst_n',
      activeLevel: 'low' as const,
      width: 1,
    },
    request: {
      signalId: 3,
      path: 'top.req',
      activeLevel: 'high' as const,
      width: 1,
    },
    operandA: {
      signalId: 4,
      path: 'top.operand_a',
      activeLevel: 'high' as const,
      width: 8,
    },
    operandB: {
      signalId: 5,
      path: 'top.operand_b',
      activeLevel: 'high' as const,
      width: 8,
    },
    grant: {
      signalId: 6,
      path: 'top.gnt',
      activeLevel: 'high' as const,
      width: 1,
    },
    valid: {
      signalId: 7,
      path: 'top.valid',
      activeLevel: 'high' as const,
      width: 1,
    },
    result: {
      signalId: 8,
      path: 'top.result',
      activeLevel: 'high' as const,
      width: 9,
    },
  });

  const parameters = defaultParameterValues(schema.parameters);
  const timing = defaultParameterValues(schema.timing);

  it('passes a complete, consistent mapping', () => {
    expect(validateProtocolMapping(schema, completeBindings(), parameters, timing, byId)).toEqual([]);
  });

  it('reports required signals that are not mapped', () => {
    const issues = validateProtocolMapping(
      schema,
      defaultSignalBindings(schema.signals),
      parameters,
      timing,
      byId,
    );

    expect(issues).toHaveLength(schema.signals.length);
    expect(issues[0].message).toBe('Clock is required but not mapped.');
  });

  it('reports a binding that points outside this VCD', () => {
    const bindings = completeBindings();
    bindings.request = { ...bindings.request, signalId: 99 };

    const issues = validateProtocolMapping(schema, bindings, parameters, timing, byId);

    expect(issues[0].message).toContain('points at a signal that is not in this VCD');
  });

  it('reports width mismatches and reused signals', () => {
    const bindings = completeBindings();
    bindings.operandB = {
      ...bindings.operandB,
      signalId: 4,
      path: 'top.operand_a',
    };

    const issues = validateProtocolMapping(schema, bindings, parameters, timing, byId);

    expect(issues.map((issue) => issue.message)).toContain(
      'Operand A and Operand B are all mapped to the same VCD signal.',
    );
  });

  it('reports a chosen width outside the schema range', () => {
    const bindings = completeBindings();
    bindings.operandA = { ...bindings.operandA, width: 999 };

    const issues = validateProtocolMapping(schema, bindings, parameters, timing, byId);

    expect(issues[0].message).toContain('width 999 is outside the allowed 1–256');
  });

  it('reports a width that disagrees with the VCD signal', () => {
    const bindings = completeBindings();
    bindings.result = { ...bindings.result, width: 8 };

    const issues = validateProtocolMapping(schema, bindings, parameters, timing, byId);

    expect(issues.map((issue) => issue.message)).toContain('Result expects 8 bits but result is 9.');
  });

  it('reports a width-relation that the mapped signals violate', () => {
    const narrow = [...vcdSignals.filter((entry) => entry.id !== 8), signal(8, 'result', 8)];
    const issues = validateProtocolMapping(
      schema,
      {
        ...completeBindings(),
        result: {
          signalId: 8,
          path: 'top.result',
          activeLevel: 'high',
          width: 8,
        },
      },
      parameters,
      timing,
      new Map(narrow.map((entry) => [entry.id, entry] as const)),
    );

    expect(issues.some((issue) => issue.message.includes('must be 9 bits to satisfy'))).toBe(true);
  });

  it('reports a minimum latency above its maximum', () => {
    const issues = validateProtocolMapping(
      schema,
      completeBindings(),
      parameters,
      { ...timing, minimumGrantLatency: 100, maximumGrantLatency: 4 },
      byId,
    );

    expect(issues[0]).toMatchObject({
      scope: 'timing',
      key: 'maximumGrantLatency',
    });
    expect(issues[0].message).toContain('cannot exceed maximum latency');
  });

  it('reports parameter and timing values that break their own spec', () => {
    const issues = validateProtocolMapping(
      schema,
      completeBindings(),
      { ...parameters, abortMode: 'sometimes' },
      {
        ...timing,
        grantPulseWidth: 0,
        validLatency: 1.5,
        maximumGrantLatency: 'abc',
      },
      byId,
    );

    const messages = issues.map((issue) => issue.message);
    expect(messages).toContain('Request withdrawal must be one of aborted, fail, ignore.');
    expect(messages).toContain('Grant pulse width must be at least 1 cycles.');
    expect(messages).toContain('Grant-to-Valid latency must be a whole number.');
    expect(messages).toContain('Maximum Request-to-Grant latency must be a number.');
  });

  it('reports required parameters left blank', () => {
    const issues = validateProtocolMapping(
      schema,
      completeBindings(),
      { ...parameters, abortMode: '' },
      timing,
      byId,
    );

    expect(issues.map((issue) => issue.message)).toContain('Request withdrawal is required.');
  });
});

describe('protocol mapping files', () => {
  const schema: ProtocolSchema = {
    kind: 'edva-protocol-schema',
    schemaVersion: 1,
    name: 'Handshake',
    version: '1.0.0',
    signals: [
      {
        key: 'clock',
        label: 'Clock',
        role: 'clock',
        required: true,
        type: 'scalar',
        width: 1,
        activeLevel: 'high',
      },
      {
        key: 'data',
        label: 'Data',
        role: 'payload',
        required: true,
        type: 'vector',
        width: { min: 1, max: 32, default: 8 },
      },
    ],
    parameters: [],
    timing: [],
    rules: [],
  };

  const mapping: ProtocolMappingFile = {
    kind: 'edva-protocol-mapping',
    version: 1,
    savedAt: '2026-01-01T00:00:00.000Z',
    sourceKey: 'dump.vcd',
    protocol: schema,
    parameters: {},
    timing: {},
    signals: {
      clock: { signalId: 7, path: 'top.clk', activeLevel: 'high', width: 1 },
      data: { signalId: 9, path: 'top.data', activeLevel: 'high', width: 8 },
    },
  };

  it('round-trips a saved mapping', () => {
    const parsed = parseProtocolMappingFile(JSON.stringify(mapping));

    expect(parsed?.sourceKey).toBe('dump.vcd');
    expect(parsed?.protocol.signals).toHaveLength(2);
  });

  it('rejects a mapping whose envelope or embedded schema is broken', () => {
    expect(parseProtocolMappingFile('nope')).toBeNull();
    expect(parseProtocolMappingFile(JSON.stringify({ ...mapping, version: 2 }))).toBeNull();
    expect(parseProtocolMappingFile(JSON.stringify({ ...mapping, protocol: { kind: 'other' } }))).toBeNull();
  });

  it('rebinds saved paths to the ids of the current capture', () => {
    const resolved = resolveProtocolMapping(mapping, [signal(3, 'clk'), signal(4, 'data', 8)]);

    expect(resolved?.signals.clock.signalId).toBe(3);
    expect(resolved?.signals.data.signalId).toBe(4);
    expect(mappedSignalIds(resolved!)).toEqual([3, 4]);
  });

  it('leaves a path that no longer exists unmapped', () => {
    const resolved = resolveProtocolMapping(mapping, [signal(3, 'clk')]);

    expect(resolved?.signals.clock.signalId).toBe(3);
    expect(resolved?.signals.data.signalId).toBeNull();
    expect(resolved?.signals.data.path).toBe('top.data');
    expect(mappedSignalIds(resolved!)).toEqual([3]);
  });
});

describe('autoMapProtocolSignals', () => {
  it('scores exact names above suffixes above substrings', () => {
    expect(nameMatchScore('top.clock', 'clock', 'clock')).toBe(100);
    expect(nameMatchScore('top.clk', 'clk', 'clock')).toBe(100);
    expect(nameMatchScore('top.rst_n', 'rst_n', 'reset')).toBe(100);
    expect(nameMatchScore('top.bus_rst', 'bus_rst', 'reset')).toBe(80);
    expect(nameMatchScore('top.bus_request_q', 'bus_request_q', 'request')).toBe(50);
    expect(nameMatchScore('top.unrelated', 'unrelated', 'grant')).toBe(0);
  });

  it('maps a conventionally named design in one pass', () => {
    const schema = REQUEST_GRANT_PROTOCOL;
    const signals = [
      signal(1, 'clk'),
      signal(2, 'rst_n'),
      signal(3, 'req'),
      signal(4, 'gnt'),
      signal(5, 'valid'),
      signal(6, 'operandA', 8),
      signal(7, 'operandB', 8),
      signal(8, 'result', 9),
    ];

    const result = autoMapProtocolSignals(schema, signals, defaultSignalBindings(schema.signals));

    expect(result.matched).toBe(8);
    expect(result.ambiguous).toBe(0);
    expect(result.bindings.clock.signalId).toBe(1);
    expect(result.bindings.reset.path).toBe('top.rst_n');
    expect(result.bindings.result.width).toBe(9);
  });

  it('leaves a tie unmapped instead of guessing', () => {
    const schema = REQUEST_GRANT_PROTOCOL;
    const signals = [signal(1, 'clk'), signal(2, 'req'), signal(3, 'req')];

    const result = autoMapProtocolSignals(schema, signals, defaultSignalBindings(schema.signals));

    expect(result.bindings.request.signalId).toBeNull();
    expect(result.ambiguous).toBe(1);
    expect(result.matched).toBe(1);
  });

  it('never reuses a signal already bound to another role', () => {
    const schema = REQUEST_GRANT_PROTOCOL;
    const signals = [signal(1, 'clk'), signal(2, 'req')];
    const bindings = {
      ...defaultSignalBindings(schema.signals),
      grant: {
        signalId: 2,
        path: 'top.req',
        activeLevel: 'high' as const,
        width: 1,
      },
    };

    const result = autoMapProtocolSignals(schema, signals, bindings);

    expect(result.bindings.request.signalId).toBeNull();
  });

  it('ranks width-compatible options first and filters by query', () => {
    const signals = [signal(1, 'wide', 8), signal(2, 'narrow', 1), signal(3, 'other', 1)];

    expect(rankedSignalOptions(signals, 1, '').map((option) => option.signal.id)).toEqual([2, 3, 1]);
    expect(rankedSignalOptions(signals, null, 'WIDE').map((option) => option.signal.id)).toEqual([1]);
  });
});
