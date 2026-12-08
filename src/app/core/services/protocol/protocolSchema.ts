import type { VcdSignal } from '../../domain/models/vcd';
import type {
  ProtocolIssue,
  ProtocolParameterSpec,
  ProtocolParameterValue,
  ProtocolPayloadCaptureSpec,
  ProtocolRelativeEventSpec,
  ProtocolRuleCheck,
  ProtocolRuleCondition,
  ProtocolRuleSpec,
  ProtocolSchema,
  ProtocolSchemaParseResult,
  ProtocolSignalBinding,
  ProtocolSignalSpec,
} from '../../domain/models/protocol';

const SIGNAL_ROLES = new Set<string>([
  'clock',
  'reset',
  'request',
  'grant',
  'valid',
  'ready',
  'enable',
  'ack',
  'busy',
  'payload',
  'address',
  'command',
  'opcode',
  'id',
  'tag',
  'length',
  'priority',
  'error',
  'response',
  'status',
  'control',
  'data',
  'custom',
]);
const SIGNAL_TYPES = new Set<string>(['scalar', 'vector']);
const PARAMETER_TYPES = new Set<string>(['integer', 'number', 'boolean', 'enum', 'time']);
const RULE_SEVERITIES = new Set<string>(['error', 'warning', 'info']);
const DISPLAY_FORMATS = new Set<string>(['hex', 'decimal', 'binary', 'signed']);
const KEY_PATTERN = /^[A-Za-z][A-Za-z0-9_]*$/;

/**
 * Parses and validates an uploaded protocol definition.
 *
 * Everything is rejected up front rather than defaulted, because a schema that
 * silently loses a signal produces a mapping that looks complete and checks
 * nothing. Warnings cover choices that are legal but probably unintended.
 */
export function parseProtocolSchema(text: string): ProtocolSchemaParseResult {
  let value: unknown;
  try {
    value = JSON.parse(text);
  } catch (error) {
    return {
      ok: false,
      errors: [`Not valid JSON: ${error instanceof Error ? error.message : 'parse failed'}`],
    };
  }
  return validateProtocolSchema(value);
}

export function validateProtocolSchema(value: unknown): ProtocolSchemaParseResult {
  const errors: string[] = [];
  const warnings: string[] = [];

  if (!isRecord(value)) return { ok: false, errors: ['The schema must be a JSON object.'] };
  if (value['kind'] !== 'edva-protocol-schema') {
    errors.push('"kind" must be "edva-protocol-schema".');
  }
  if (value['schemaVersion'] !== 1) errors.push('"schemaVersion" must be 1.');
  if (!nonEmptyString(value['name'])) errors.push('"name" is required.');
  if (!nonEmptyString(value['version'])) errors.push('"version" is required.');

  const rawSignals = asArray(value['signals']);
  if (!rawSignals || !rawSignals.length) {
    errors.push('"signals" must be a non-empty array.');
  }

  const signals: ProtocolSignalSpec[] = [];
  const seenKeys = new Set<string>();
  for (const [index, entry] of (rawSignals ?? []).entries()) {
    const where = `signals[${index}]`;
    if (!isRecord(entry)) {
      errors.push(`${where} must be an object.`);
      continue;
    }
    const key = entry['key'];
    if (!nonEmptyString(key) || !KEY_PATTERN.test(key)) {
      errors.push(`${where}.key must start with a letter and use only letters, digits or _.`);
      continue;
    }
    if (seenKeys.has(key)) {
      errors.push(`${where}.key "${key}" is used more than once.`);
      continue;
    }
    seenKeys.add(key);

    const role = entry['role'];
    if (!nonEmptyString(role) || !SIGNAL_ROLES.has(role)) {
      errors.push(`${where}.role is not supported.`);
      continue;
    }
    const type = entry['type'];
    if (!nonEmptyString(type) || !SIGNAL_TYPES.has(type)) {
      errors.push(`${where}.type must be "scalar" or "vector".`);
      continue;
    }
    const width = parseWidth(entry['width'], where, errors);
    if (width === null) continue;
    if (type === 'scalar' && width !== 1) {
      errors.push(`${where} is scalar, so its width must be 1.`);
      continue;
    }
    const activeLevel = entry['activeLevel'];
    if (activeLevel !== undefined && activeLevel !== 'high' && activeLevel !== 'low') {
      errors.push(`${where}.activeLevel must be "high" or "low".`);
      continue;
    }
    if ((role === 'clock' || role === 'reset') && width !== 1) {
      errors.push(`${where} has role "${role}", which must be one bit wide.`);
      continue;
    }

    signals.push({
      key,
      label: nonEmptyString(entry['label']) ? entry['label'] : key,
      role: role as ProtocolSignalSpec['role'],
      required: entry['required'] !== false,
      type: type as ProtocolSignalSpec['type'],
      width,
      activeLevel: activeLevel ?? 'high',
      polarityConfigurable: entry['polarityConfigurable'] !== false,
      description: nonEmptyString(entry['description']) ? entry['description'] : undefined,
    });
  }

  if (signals.length && !signals.some((signal) => signal.role === 'clock')) {
    warnings.push('No clock signal is declared; cycle-based rules cannot be checked.');
  }
  if (signals.length && !signals.some((signal) => signal.required)) {
    warnings.push('Every signal is optional, so an empty mapping will validate.');
  }

  const parameters = parseParameters(value['parameters'], 'parameters', errors);
  const timing = parseParameters(value['timing'], 'timing', errors);
  const paramKeys = new Set([...parameters, ...timing].map((spec) => spec.key));
  if (paramKeys.size !== parameters.length + timing.length) {
    errors.push('A key is used by both a parameter and a timing entry.');
  }

  const rules: ProtocolRuleSpec[] = [];
  const ruleIds = new Set<string>();
  const rawRules = value['rules'];
  if (rawRules !== undefined && !Array.isArray(rawRules)) {
    errors.push('"rules" must be an array when present.');
  } else {
    for (const [index, entry] of (asArray(rawRules) ?? []).entries()) {
      const where = `rules[${index}]`;
      if (!isRecord(entry)) {
        errors.push(`${where} must be an object.`);
        continue;
      }
      const id = entry['id'];
      if (!nonEmptyString(id)) {
        errors.push(`${where}.id is required.`);
        continue;
      }
      if (ruleIds.has(id)) {
        errors.push(`${where}.id "${id}" is used more than once.`);
        continue;
      }
      ruleIds.add(id);
      const description = entry['description'];
      if (!nonEmptyString(description)) {
        errors.push(`${where}.description is required.`);
        continue;
      }
      const severity = entry['severity'];
      if (!nonEmptyString(severity) || !RULE_SEVERITIES.has(severity)) {
        errors.push(`${where}.severity must be error, warning or info.`);
        continue;
      }
      const appliesTo = Array.isArray(entry['appliesTo']) ? stringList(entry['appliesTo']) : undefined;
      for (const signalKey of appliesTo ?? []) {
        if (!seenKeys.has(signalKey)) {
          warnings.push(`${where} refers to unknown signal "${signalKey}".`);
        }
      }
      const check = parseRuleCheck(entry['check'], where, seenKeys, paramKeys, errors);
      const enabledWhen = parseRuleCondition(entry['enabledWhen'], where, paramKeys, errors);
      rules.push({
        id,
        description,
        severity: severity as ProtocolRuleSpec['severity'],
        expression: nonEmptyString(entry['expression']) ? entry['expression'] : undefined,
        appliesTo,
        check,
        enabledWhen,
      });
    }
  }

  if (errors.length) return { ok: false, errors };

  return {
    ok: true,
    warnings,
    schema: {
      kind: 'edva-protocol-schema',
      schemaVersion: 1,
      name: value['name'] as string,
      version: value['version'] as string,
      description: nonEmptyString(value['description']) ? value['description'] : undefined,
      signals,
      parameters,
      timing,
      rules,
    },
  };
}

/**
 * Checks a configured mapping against the loaded VCD.
 *
 * Errors block saving; warnings do not. Width and role mismatches are errors
 * because they mean the mapping would read the wrong bits, while sharing one
 * VCD signal between two logical roles is only suspicious.
 */
export function validateProtocolMapping(
  schema: ProtocolSchema,
  bindings: Readonly<Record<string, ProtocolSignalBinding>>,
  parameters: Readonly<Record<string, ProtocolParameterValue>>,
  timing: Readonly<Record<string, ProtocolParameterValue>>,
  signalsById: ReadonlyMap<number, VcdSignal>,
): ProtocolIssue[] {
  const issues: ProtocolIssue[] = [];
  const usedBy = new Map<number, string[]>();

  for (const spec of schema.signals) {
    const binding = bindings[spec.key];
    if (!binding || binding.signalId === null) {
      if (spec.required) {
        issues.push({
          severity: 'error',
          scope: 'signal',
          key: spec.key,
          message: `${spec.label} is required but not mapped.`,
        });
      }
      continue;
    }

    const signal = signalsById.get(binding.signalId);
    if (!signal) {
      issues.push({
        severity: 'error',
        scope: 'signal',
        key: spec.key,
        message: `${spec.label} points at a signal that is not in this VCD.`,
      });
      continue;
    }

    usedBy.set(binding.signalId, [...(usedBy.get(binding.signalId) ?? []), spec.label]);

    const expected = typeof spec.width === 'number' ? spec.width : (binding.width ?? spec.width.default);
    if (typeof spec.width !== 'number') {
      if (expected < spec.width.min || expected > spec.width.max) {
        issues.push({
          severity: 'error',
          scope: 'signal',
          key: spec.key,
          message: `${spec.label} width ${expected} is outside the allowed ${spec.width.min}–${spec.width.max}.`,
        });
        continue;
      }
    }
    if (signal.width !== expected) {
      issues.push({
        severity: 'error',
        scope: 'signal',
        key: spec.key,
        message: `${spec.label} expects ${expected} bit${expected === 1 ? '' : 's'} but ${signal.name} is ${signal.width}.`,
      });
    }
    if (spec.role === 'clock' && signal.width !== 1) {
      issues.push({
        severity: 'error',
        scope: 'signal',
        key: spec.key,
        message: `${spec.label} is the clock, so it must be one bit.`,
      });
    }
  }

  for (const labels of usedBy.values()) {
    if (labels.length > 1) {
      issues.push({
        severity: 'error',
        scope: 'signal',
        message: `${labels.join(' and ')} are all mapped to the same VCD signal.`,
      });
    }
  }

  issues.push(...checkParameters(schema.parameters, parameters, 'parameter'));
  issues.push(...checkParameters(schema.timing, timing, 'timing'));

  for (const rule of schema.rules ?? []) {
    if (rule.check?.kind === 'response-window' && ruleEnabled(rule.enabledWhen, parameters, timing)) {
      const minimum = rule.check.minimumCyclesParameter
        ? numericConfiguredValue(rule.check.minimumCyclesParameter, parameters, timing)
        : (rule.check.minimumCycles ?? 0);
      const maximum = rule.check.maximumCyclesParameter
        ? numericConfiguredValue(rule.check.maximumCyclesParameter, parameters, timing)
        : rule.check.maximumCycles;
      if (minimum !== undefined && maximum !== undefined && minimum > maximum) {
        const maximumKey = rule.check.maximumCyclesParameter;
        issues.push({
          severity: 'error',
          scope: schema.timing?.some((entry) => entry.key === maximumKey) ? 'timing' : 'parameter',
          key: maximumKey,
          message: `${rule.description} Minimum latency (${minimum}) cannot exceed maximum latency (${maximum}).`,
        });
      }
    }
    if (rule.check?.kind !== 'width-relation' || !ruleEnabled(rule.enabledWhen, parameters, timing)) {
      continue;
    }
    const baseBinding = bindings[rule.check.base];
    const baseSignalId = baseBinding?.signalId ?? null;
    const baseSignal = baseSignalId === null ? undefined : signalsById.get(baseSignalId);
    if (!baseSignal) continue;
    for (const relation of rule.check.related) {
      const binding = bindings[relation.signal];
      const relatedId = binding?.signalId ?? null;
      const signal = relatedId === null ? undefined : signalsById.get(relatedId);
      if (!signal || signal.width === baseSignal.width + relation.offset) continue;
      const label = schema.signals.find((entry) => entry.key === relation.signal)?.label ?? relation.signal;
      issues.push({
        severity: 'error',
        scope: 'signal',
        key: relation.signal,
        message: `${label} must be ${baseSignal.width + relation.offset} bits to satisfy ${rule.description}.`,
      });
    }
  }
  return issues;
}

function parseRuleCondition(
  raw: unknown,
  where: string,
  parameterKeys: ReadonlySet<string>,
  errors: string[],
): ProtocolRuleCondition | undefined {
  if (raw === undefined) return undefined;
  const parameter = isRecord(raw) ? raw['parameter'] : undefined;
  if (!nonEmptyString(parameter) || !parameterKeys.has(parameter)) {
    errors.push(`${where}.enabledWhen.parameter must name a declared parameter.`);
    return undefined;
  }
  const equals = (raw as Record<string, unknown>)['equals'];
  if (!['string', 'number', 'boolean'].includes(typeof equals)) {
    errors.push(`${where}.enabledWhen.equals must be a string, number, or boolean.`);
    return undefined;
  }
  return { parameter, equals: equals as ProtocolParameterValue };
}

function parseRuleCheck(
  raw: unknown,
  where: string,
  signalKeys: ReadonlySet<string>,
  parameterKeys: ReadonlySet<string>,
  errors: string[],
): ProtocolRuleCheck | undefined {
  if (raw === undefined) return undefined;
  if (!isRecord(raw) || !nonEmptyString(raw['kind'])) {
    errors.push(`${where}.check must be an object with a supported kind.`);
    return undefined;
  }
  const signal = (field: string): string | null => {
    const value = raw[field];
    if (!nonEmptyString(value) || !signalKeys.has(value)) {
      errors.push(`${where}.check.${field} must name a declared signal.`);
      return null;
    }
    return value;
  };
  const parameter = (field: string): string | null => {
    const value = raw[field];
    if (!nonEmptyString(value) || !parameterKeys.has(value)) {
      errors.push(`${where}.check.${field} must name a declared parameter.`);
      return null;
    }
    return value;
  };
  const declaredSignals = (field: string): string[] | null => {
    const tracked = stringList(raw[field]);
    if (!tracked.length || tracked.some((key) => !signalKeys.has(key))) {
      errors.push(`${where}.check.${field} must be a non-empty list of declared signals.`);
      return null;
    }
    return tracked;
  };

  if (raw['kind'] === 'requires-active') {
    const target = signal('signal');
    const requires = signal('requires');
    return target && requires ? { kind: 'requires-active', signal: target, requires } : undefined;
  }

  if (raw['kind'] === 'response-window') {
    const trigger = signal('trigger');
    const response = signal('response');
    const maximumCyclesParameter = optionalParameter(raw, 'maximumCyclesParameter', parameter);
    const maximumCycles = optionalNonNegativeInteger(raw, 'maximumCycles', where, errors);
    const minimumCyclesParameter = optionalParameter(raw, 'minimumCyclesParameter', parameter);
    const minimumCycles = raw['minimumCycles'] === undefined ? 0 : numberOrUndefined(raw['minimumCycles']);
    if (minimumCycles === undefined || !Number.isInteger(minimumCycles) || minimumCycles < 0) {
      errors.push(`${where}.check.minimumCycles must be a non-negative whole number.`);
      return undefined;
    }
    // Validation must be idempotent: a schema that validated once is written to
    // the library, downloaded and re-imported, so the defaults filled in here
    // have to be re-readable. Emitting both the literal and the parameter would
    // trip the "cannot use both" rule on the way back in.
    const emittedMinimumCycles = minimumCyclesParameter ? undefined : minimumCycles;
    if (!maximumCyclesParameter && maximumCycles === undefined) {
      errors.push(`${where}.check needs maximumCycles or maximumCyclesParameter.`);
      return undefined;
    }
    if (maximumCyclesParameter && raw['maximumCycles'] !== undefined) {
      errors.push(`${where}.check cannot use both maximumCycles and maximumCyclesParameter.`);
      return undefined;
    }
    if (minimumCyclesParameter && raw['minimumCycles'] !== undefined) {
      errors.push(`${where}.check cannot use both minimumCycles and minimumCyclesParameter.`);
      return undefined;
    }
    const cancel = raw['cancel'] === undefined ? undefined : (signal('cancel') ?? undefined);
    const cancelModeParameter = optionalParameter(raw, 'cancelModeParameter', parameter);
    const timeoutModeParameter = optionalParameter(raw, 'timeoutModeParameter', parameter);
    const resetModeParameter = optionalParameter(raw, 'resetModeParameter', parameter);
    const orphanModeParameter = optionalParameter(raw, 'orphanModeParameter', parameter);
    const maximumOutstandingParameter = optionalParameter(raw, 'maximumOutstandingParameter', parameter);
    const maximumOutstanding = optionalPositiveInteger(raw, 'maximumOutstanding', where, errors);
    if (maximumOutstandingParameter && raw['maximumOutstanding'] !== undefined) {
      errors.push(`${where}.check cannot use both maximumOutstanding and maximumOutstandingParameter.`);
      return undefined;
    }
    const triggerId = raw['triggerId'] === undefined ? undefined : (signal('triggerId') ?? undefined);
    const responseId = raw['responseId'] === undefined ? undefined : (signal('responseId') ?? undefined);
    if (Boolean(triggerId) !== Boolean(responseId)) {
      errors.push(`${where}.check.triggerId and responseId must be provided together.`);
      return undefined;
    }
    const reportOrphanResponse = booleanOrUndefined(
      raw['reportOrphanResponse'],
      where,
      'reportOrphanResponse',
      errors,
    );
    const recordTransaction = booleanOrUndefined(
      raw['recordTransaction'],
      where,
      'recordTransaction',
      errors,
    );
    const captures = parsePayloadCaptures(raw['captures'], where, signalKeys, errors);
    return trigger && response
      ? {
          kind: 'response-window',
          trigger,
          response,
          maximumCyclesParameter,
          maximumCycles,
          minimumCyclesParameter,
          minimumCycles: emittedMinimumCycles,
          cancel,
          cancelModeParameter,
          timeoutModeParameter,
          resetModeParameter,
          reportOrphanResponse,
          orphanModeParameter,
          maximumOutstandingParameter,
          maximumOutstanding,
          triggerId,
          responseId,
          recordTransaction,
          captures,
        }
      : undefined;
  }

  if (raw['kind'] === 'minimum-active') {
    const target = signal('signal');
    const cyclesParameter = parameter('cyclesParameter');
    const maximumCyclesParameter = optionalParameter(raw, 'maximumCyclesParameter', parameter);
    return target && cyclesParameter
      ? {
          kind: 'minimum-active',
          signal: target,
          cyclesParameter,
          maximumCyclesParameter,
        }
      : undefined;
  }

  if (raw['kind'] === 'stable-window') {
    const trigger = signal('trigger');
    const response = signal('response');
    const tracked = declaredSignals('signals');
    if (!tracked) return undefined;
    const cancel = raw['cancel'] === undefined ? undefined : (signal('cancel') ?? undefined);
    return trigger && response
      ? { kind: 'stable-window', trigger, response, signals: tracked, cancel }
      : undefined;
  }

  if (raw['kind'] === 'value-operation') {
    const trigger = signal('trigger');
    const response = signal('response');
    const output = signal('output');
    const inputs = declaredSignals('inputs');
    if (!inputs) return undefined;
    const operation = raw['operation'];
    if (operation !== 'add' && operation !== 'subtract' && operation !== 'equal') {
      errors.push(`${where}.check.operation must be add, subtract, or equal.`);
      return undefined;
    }
    const reportOrphanResponse = booleanOrUndefined(
      raw['reportOrphanResponse'],
      where,
      'reportOrphanResponse',
      errors,
    );
    return trigger && response && output
      ? {
          kind: 'value-operation',
          trigger,
          response,
          inputs,
          output,
          operation,
          reportOrphanResponse,
        }
      : undefined;
  }

  if (raw['kind'] === 'known-values') {
    const tracked = declaredSignals('signals');
    if (!tracked) return undefined;
    const when = raw['when'] === undefined ? undefined : (signal('when') ?? undefined);
    return { kind: 'known-values', signals: tracked, when };
  }

  if (raw['kind'] === 'payload-window') {
    const trigger = signal('trigger');
    const payload = signal('signal');
    const relativeEvent = (
      field: 'validFrom' | 'validUntil' | 'sampleAt',
    ): ProtocolRelativeEventSpec | null => {
      const event = raw[field];
      const location = `${where}.check.${field}`;
      if (!isRecord(event) || !nonEmptyString(event['signal']) || !signalKeys.has(event['signal'])) {
        errors.push(`${location}.signal must name a declared signal.`);
        return null;
      }
      if (event['edge'] !== 'rise' && event['edge'] !== 'fall') {
        errors.push(`${location}.edge must be rise or fall.`);
        return null;
      }
      const offsetCycles = event['offsetCycles'] === undefined ? 0 : numberOrUndefined(event['offsetCycles']);
      if (offsetCycles === undefined || !Number.isInteger(offsetCycles) || offsetCycles < 0) {
        errors.push(`${location}.offsetCycles must be a non-negative whole number.`);
        return null;
      }
      return { signal: event['signal'], edge: event['edge'], offsetCycles };
    };
    const validFrom = relativeEvent('validFrom');
    const validUntil = relativeEvent('validUntil');
    const sampleAt = relativeEvent('sampleAt');
    const required = booleanOrUndefined(raw['required'], where, 'required', errors);
    const allowUnknown = booleanOrUndefined(raw['allowUnknown'], where, 'allowUnknown', errors);
    const stability = raw['stability'] === undefined ? 'sample' : raw['stability'];
    if (stability !== 'sample' && stability !== 'window') {
      errors.push(`${where}.check.stability must be sample or window.`);
      return undefined;
    }
    const format = raw['format'];
    if (format !== undefined && (!nonEmptyString(format) || !DISPLAY_FORMATS.has(format))) {
      errors.push(`${where}.check.format must be hex, decimal, binary, or signed.`);
      return undefined;
    }
    const maximumOutstandingParameter = optionalParameter(raw, 'maximumOutstandingParameter', parameter);
    const maximumOutstanding = optionalPositiveInteger(raw, 'maximumOutstanding', where, errors);
    if (maximumOutstandingParameter && raw['maximumOutstanding'] !== undefined) {
      errors.push(`${where}.check cannot use both maximumOutstanding and maximumOutstandingParameter.`);
      return undefined;
    }
    const qualifier = raw['qualifier'] === undefined ? undefined : (signal('qualifier') ?? undefined);
    const qualifierScope = raw['qualifierScope'] === undefined ? 'sample' : raw['qualifierScope'];
    if (qualifierScope !== 'sample' && qualifierScope !== 'window') {
      errors.push(`${where}.check.qualifierScope must be sample or window.`);
      return undefined;
    }
    if (!qualifier && raw['qualifierScope'] !== undefined) {
      errors.push(`${where}.check.qualifierScope requires qualifier.`);
      return undefined;
    }
    const triggerId = raw['triggerId'] === undefined ? undefined : (signal('triggerId') ?? undefined);
    const responseId = raw['responseId'] === undefined ? undefined : (signal('responseId') ?? undefined);
    if (Boolean(triggerId) !== Boolean(responseId)) {
      errors.push(`${where}.check.triggerId and responseId must be provided together.`);
      return undefined;
    }
    return trigger && payload && validFrom && validUntil && sampleAt
      ? {
          kind: 'payload-window',
          trigger,
          signal: payload,
          validFrom,
          validUntil,
          sampleAt,
          required,
          allowUnknown,
          stability,
          format: format as ProtocolPayloadCaptureSpec['format'],
          maximumOutstandingParameter,
          maximumOutstanding,
          qualifier,
          qualifierScope: qualifier ? qualifierScope : undefined,
          triggerId,
          responseId,
        }
      : undefined;
  }

  if (raw['kind'] === 'width-relation') {
    const base = signal('base');
    const relatedRaw = asArray(raw['related']);
    const related: { signal: string; offset: number }[] = [];
    if (!relatedRaw || !relatedRaw.length) {
      errors.push(`${where}.check.related must be a non-empty array.`);
      return undefined;
    }
    for (const [index, entry] of relatedRaw.entries()) {
      if (!isRecord(entry) || !nonEmptyString(entry['signal']) || !signalKeys.has(entry['signal'])) {
        errors.push(`${where}.check.related[${index}].signal must name a declared signal.`);
        continue;
      }
      const offset = entry['offset'] === undefined ? 0 : numberOrUndefined(entry['offset']);
      if (offset === undefined || !Number.isInteger(offset)) {
        errors.push(`${where}.check.related[${index}].offset must be a whole number.`);
        continue;
      }
      related.push({ signal: entry['signal'], offset });
    }
    return base && related.length === relatedRaw.length
      ? { kind: 'width-relation', base, related }
      : undefined;
  }

  errors.push(`${where}.check.kind is not supported.`);
  return undefined;
}

function parsePayloadCaptures(
  raw: unknown,
  where: string,
  signalKeys: ReadonlySet<string>,
  errors: string[],
): ProtocolPayloadCaptureSpec[] | undefined {
  if (raw === undefined) return undefined;
  const entries = asArray(raw);
  if (!entries) {
    errors.push(`${where}.check.captures must be an array.`);
    return undefined;
  }
  const captures: ProtocolPayloadCaptureSpec[] = [];
  for (const [index, entry] of entries.entries()) {
    const location = `${where}.check.captures[${index}]`;
    if (!isRecord(entry) || !nonEmptyString(entry['signal']) || !signalKeys.has(entry['signal'])) {
      errors.push(`${location}.signal must name a declared signal.`);
      continue;
    }
    if (entry['at'] !== 'trigger' && entry['at'] !== 'response') {
      errors.push(`${location}.at must be trigger or response.`);
      continue;
    }
    const format = entry['format'];
    if (format !== undefined && (!nonEmptyString(format) || !DISPLAY_FORMATS.has(format))) {
      errors.push(`${location}.format must be hex, decimal, binary, or signed.`);
      continue;
    }
    captures.push({
      signal: entry['signal'],
      at: entry['at'],
      format: format as ProtocolPayloadCaptureSpec['format'],
    });
  }
  return captures;
}

function optionalParameter(
  raw: Readonly<Record<string, unknown>>,
  field: string,
  parse: (field: string) => string | null,
): string | undefined {
  return raw[field] === undefined ? undefined : (parse(field) ?? undefined);
}

function optionalNonNegativeInteger(
  raw: Readonly<Record<string, unknown>>,
  field: string,
  where: string,
  errors: string[],
): number | undefined {
  if (raw[field] === undefined) return undefined;
  const value = numberOrUndefined(raw[field]);
  if (value === undefined || !Number.isInteger(value) || value < 0) {
    errors.push(`${where}.check.${field} must be a non-negative whole number.`);
    return undefined;
  }
  return value;
}

function optionalPositiveInteger(
  raw: Readonly<Record<string, unknown>>,
  field: string,
  where: string,
  errors: string[],
): number | undefined {
  if (raw[field] === undefined) return undefined;
  const value = numberOrUndefined(raw[field]);
  if (value === undefined || !Number.isInteger(value) || value < 1) {
    errors.push(`${where}.check.${field} must be a positive whole number.`);
    return undefined;
  }
  return value;
}

function booleanOrUndefined(
  value: unknown,
  where: string,
  field: string,
  errors: string[],
): boolean | undefined {
  if (value === undefined) return undefined;
  if (typeof value !== 'boolean') {
    errors.push(`${where}.check.${field} must be true or false.`);
    return undefined;
  }
  return value;
}

/** True when a rule has no parameter gate, or its gate matches the configured value. */
export function ruleEnabled(
  condition: ProtocolRuleCondition | undefined,
  parameters: Readonly<Record<string, ProtocolParameterValue>>,
  timing: Readonly<Record<string, ProtocolParameterValue>>,
): boolean {
  if (!condition) return true;
  return (parameters[condition.parameter] ?? timing[condition.parameter]) === condition.equals;
}

function numericConfiguredValue(
  key: string,
  parameters: Readonly<Record<string, ProtocolParameterValue>>,
  timing: Readonly<Record<string, ProtocolParameterValue>>,
): number | undefined {
  const value = parameters[key] ?? timing[key];
  if (value === '' || value === undefined) return undefined;
  const numeric = Number(value);
  return Number.isFinite(numeric) ? numeric : undefined;
}

function checkParameters(
  specs: readonly ProtocolParameterSpec[] | undefined,
  values: Readonly<Record<string, ProtocolParameterValue>>,
  scope: 'parameter' | 'timing',
): ProtocolIssue[] {
  const issues: ProtocolIssue[] = [];
  for (const spec of specs ?? []) {
    const value = values[spec.key];
    if (value === undefined || value === '') {
      if (spec.required) {
        issues.push({
          severity: 'error',
          scope,
          key: spec.key,
          message: `${spec.label} is required.`,
        });
      }
      continue;
    }
    if (spec.type === 'enum') {
      if (spec.options && !spec.options.includes(String(value))) {
        issues.push({
          severity: 'error',
          scope,
          key: spec.key,
          message: `${spec.label} must be one of ${spec.options.join(', ')}.`,
        });
      }
      continue;
    }
    if (spec.type === 'boolean') continue;

    const numeric = Number(value);
    if (!Number.isFinite(numeric)) {
      issues.push({
        severity: 'error',
        scope,
        key: spec.key,
        message: `${spec.label} must be a number.`,
      });
      continue;
    }
    if (spec.type === 'integer' && !Number.isInteger(numeric)) {
      issues.push({
        severity: 'error',
        scope,
        key: spec.key,
        message: `${spec.label} must be a whole number.`,
      });
      continue;
    }
    if (spec.min !== undefined && numeric < spec.min) {
      issues.push({
        severity: 'error',
        scope,
        key: spec.key,
        message: `${spec.label} must be at least ${spec.min}${spec.unit ? ` ${spec.unit}` : ''}.`,
      });
    }
    if (spec.max !== undefined && numeric > spec.max) {
      issues.push({
        severity: 'error',
        scope,
        key: spec.key,
        message: `${spec.label} must be at most ${spec.max}${spec.unit ? ` ${spec.unit}` : ''}.`,
      });
    }
  }
  return issues;
}

function parseParameters(raw: unknown, where: string, errors: string[]): ProtocolParameterSpec[] {
  if (raw === undefined) return [];
  const entries = asArray(raw);
  if (!entries) {
    errors.push(`"${where}" must be an array when present.`);
    return [];
  }
  const specs: ProtocolParameterSpec[] = [];
  const seen = new Set<string>();
  for (const [index, entry] of entries.entries()) {
    const at = `${where}[${index}]`;
    if (!isRecord(entry)) {
      errors.push(`${at} must be an object.`);
      continue;
    }
    const key = entry['key'];
    if (!nonEmptyString(key) || !KEY_PATTERN.test(key)) {
      errors.push(`${at}.key must start with a letter and use only letters, digits or _.`);
      continue;
    }
    if (seen.has(key)) {
      errors.push(`${at}.key "${key}" is used more than once.`);
      continue;
    }
    seen.add(key);
    const type = entry['type'];
    if (!nonEmptyString(type) || !PARAMETER_TYPES.has(type)) {
      errors.push(`${at}.type must be one of integer, number, boolean, enum, time.`);
      continue;
    }
    const options =
      type === 'enum' && Array.isArray(entry['options']) ? stringList(entry['options']) : undefined;
    if (type === 'enum' && (!options || !options.length)) {
      errors.push(`${at} is an enum, so it needs a non-empty "options" array.`);
      continue;
    }
    const min = numberOrUndefined(entry['min']);
    const max = numberOrUndefined(entry['max']);
    if (min !== undefined && max !== undefined && min > max) {
      errors.push(`${at}.min is greater than its max.`);
      continue;
    }
    const fallback = entry['default'];
    if (fallback !== undefined) {
      if (type === 'boolean' && typeof fallback !== 'boolean') {
        errors.push(`${at}.default must be true or false.`);
        continue;
      }
      const fallbackText = scalarText(fallback);
      if (type === 'enum' && (fallbackText === null || !options?.includes(fallbackText))) {
        errors.push(`${at}.default must be one of its options.`);
        continue;
      }
      if (type !== 'boolean' && type !== 'enum') {
        const numeric = Number(fallback);
        if (!Number.isFinite(numeric)) {
          errors.push(`${at}.default must be a number.`);
          continue;
        }
        if ((min !== undefined && numeric < min) || (max !== undefined && numeric > max)) {
          errors.push(`${at}.default is outside its own min/max.`);
          continue;
        }
      }
    }
    specs.push({
      key,
      label: nonEmptyString(entry['label']) ? entry['label'] : key,
      type: type as ProtocolParameterSpec['type'],
      required: entry['required'] === true,
      default: fallback as ProtocolParameterValue | undefined,
      min,
      max,
      unit: nonEmptyString(entry['unit']) ? entry['unit'] : undefined,
      options,
      description: nonEmptyString(entry['description']) ? entry['description'] : undefined,
    });
  }
  return specs;
}

function parseWidth(raw: unknown, where: string, errors: string[]): ProtocolSignalSpec['width'] | null {
  if (raw === undefined) return 1;
  if (typeof raw === 'number') {
    if (!Number.isInteger(raw) || raw < 1) {
      errors.push(`${where}.width must be a whole number of at least 1.`);
      return null;
    }
    return raw;
  }
  if (!isRecord(raw)) {
    errors.push(`${where}.width must be a number or a {min,max,default} object.`);
    return null;
  }
  const min = numberOrUndefined(raw['min']);
  const max = numberOrUndefined(raw['max']);
  const fallback = numberOrUndefined(raw['default']);
  if (min === undefined || max === undefined || fallback === undefined) {
    errors.push(`${where}.width needs min, max and default.`);
    return null;
  }
  if (!Number.isInteger(min) || !Number.isInteger(max) || !Number.isInteger(fallback)) {
    errors.push(`${where}.width values must be whole numbers.`);
    return null;
  }
  if (min < 1 || min > max) {
    errors.push(`${where}.width min must be at least 1 and no greater than max.`);
    return null;
  }
  if (fallback < min || fallback > max) {
    errors.push(`${where}.width default must sit between min and max.`);
    return null;
  }
  return { min, max, default: fallback };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function nonEmptyString(value: unknown): value is string {
  return typeof value === 'string' && value.trim().length > 0;
}

function asArray(value: unknown): unknown[] | null {
  return Array.isArray(value) ? (value as unknown[]) : null;
}

function stringList(value: unknown): string[] {
  return (asArray(value) ?? []).filter(nonEmptyString);
}

/** Text of a JSON scalar; null for anything that has no meaningful string form. */
function scalarText(value: unknown): string | null {
  return typeof value === 'string'
    ? value
    : typeof value === 'number' || typeof value === 'boolean'
      ? String(value)
      : null;
}

function numberOrUndefined(value: unknown): number | undefined {
  return typeof value === 'number' && Number.isFinite(value) ? value : undefined;
}
