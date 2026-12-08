import type {
  ActiveLevel,
  ProtocolDisplayFormat,
  ProtocolParameterSpec,
  ProtocolRelativeEventSpec,
  ProtocolRuleSpec,
  ProtocolSchema,
  ProtocolSignalSpec,
} from '../../domain/models/protocol';
import { protocolSlug } from '../../domain/models/protocol';

/**
 * The in-app protocol builder.
 *
 * A user who does not want to hand-write schema JSON describes a handshake —
 * a start event, a completion event, and any number of payloads with their own
 * sampling windows — and this module compiles that description into an ordinary
 * `ProtocolSchema`. Everything downstream (validation, analysis, the mapping
 * page) then treats it exactly like an imported one.
 */

/** Which of the two transaction boundaries a payload window is anchored to. */
export type PayloadEvent = 'start-rise' | 'start-fall' | 'completion-rise' | 'completion-fall';

export type PayloadRole = 'payload' | 'address' | 'command' | 'opcode' | 'id' | 'tag' | 'data';

export interface HandshakeDraft {
  name: string;
  description: string;
  resetEnabled: boolean;
  resetActiveLevel: ActiveLevel;
  startKey: string;
  startLabel: string;
  startActiveLevel: ActiveLevel;
  requestStyle: 'pulse' | 'hold' | 'either';
  completionKey: string;
  completionLabel: string;
  completionActiveLevel: ActiveLevel;
  completionRequired: boolean;
  minimumLatency: number;
  maximumLatency: number;
  maximumOutstanding: number;
  correlationMode: 'fifo' | 'id';
  triggerIdKey: string;
  responseIdKey: string;
  completionPulseWidth: number;
}

export interface PayloadDraft {
  id: number;
  key: string;
  label: string;
  role: PayloadRole;
  width: number;
  required: boolean;
  validFrom: PayloadEvent;
  validFromOffset: number;
  validUntil: PayloadEvent;
  validUntilOffset: number;
  sampleEvent: PayloadEvent;
  sampleOffset: number;
  stability: 'sample' | 'window';
  unknownPolicy: 'fail' | 'ignore';
  qualifierEnabled: boolean;
  qualifierKey: string;
  qualifierScope: 'sample' | 'window';
  format: ProtocolDisplayFormat;
}

export const DEFAULT_HANDSHAKE_DRAFT: HandshakeDraft = {
  name: 'Custom Handshake',
  description: 'A configurable start-to-completion transaction.',
  resetEnabled: true,
  resetActiveLevel: 'low',
  startKey: 'request',
  startLabel: 'Request',
  startActiveLevel: 'high',
  requestStyle: 'hold',
  completionKey: 'grant',
  completionLabel: 'Grant',
  completionActiveLevel: 'high',
  completionRequired: true,
  minimumLatency: 0,
  maximumLatency: 8,
  maximumOutstanding: 1,
  correlationMode: 'fifo',
  triggerIdKey: '',
  responseIdKey: '',
  completionPulseWidth: 1,
};

export function createPayloadDraft(id: number): PayloadDraft {
  return {
    id,
    key: `payload${id}`,
    label: `Payload ${id}`,
    role: 'payload',
    width: 32,
    required: true,
    validFrom: 'start-rise',
    validFromOffset: 0,
    validUntil: 'completion-rise',
    validUntilOffset: 0,
    sampleEvent: 'start-rise',
    sampleOffset: 0,
    stability: 'window',
    unknownPolicy: 'fail',
    qualifierEnabled: false,
    qualifierKey: `payload${id}_valid`,
    qualifierScope: 'sample',
    format: 'hex',
  };
}

const KEY_PATTERN = /^[A-Za-z][A-Za-z0-9_]*$/;

/** Compiles the draft into a schema. Validate the draft first. */
export function buildHandshakeSchema(
  draft: HandshakeDraft,
  payloads: readonly PayloadDraft[],
): ProtocolSchema {
  const signals: ProtocolSignalSpec[] = [
    {
      key: 'clock',
      label: 'Clock',
      role: 'clock',
      required: true,
      type: 'scalar',
      width: 1,
      activeLevel: 'high',
      polarityConfigurable: true,
    },
    ...(draft.resetEnabled
      ? [
          {
            key: 'reset',
            label: 'Reset',
            role: 'reset' as const,
            required: false,
            type: 'scalar' as const,
            width: 1,
            activeLevel: draft.resetActiveLevel,
            polarityConfigurable: true,
            description: 'Optional reset; active reset clears pending transactions.',
          },
        ]
      : []),
    {
      key: draft.startKey,
      label: draft.startLabel,
      role: 'request',
      required: true,
      type: 'scalar',
      width: 1,
      activeLevel: draft.startActiveLevel,
      polarityConfigurable: true,
      description: 'Starts a transaction on its active edge.',
    },
    {
      key: draft.completionKey,
      label: draft.completionLabel,
      role: 'grant',
      required: draft.completionRequired,
      type: 'scalar',
      width: 1,
      activeLevel: draft.completionActiveLevel,
      polarityConfigurable: true,
      description:
        draft.correlationMode === 'id'
          ? 'Completes the pending transaction whose captured request ID matches the response ID.'
          : 'Completes the oldest eligible pending transaction.',
    },
    ...payloads.flatMap((payload): ProtocolSignalSpec[] => [
      {
        key: payload.key,
        label: payload.label,
        role: payload.role,
        required: payload.required,
        type: payload.width === 1 ? 'scalar' : 'vector',
        width: payload.width === 1 ? 1 : { min: 1, max: 4096, default: payload.width },
        polarityConfigurable: false,
        description: payloadRelationshipDescription(payload, draft),
      },
      ...(payload.qualifierEnabled
        ? [
            {
              key: payload.qualifierKey,
              label: `${payload.label} valid`,
              role: 'valid' as const,
              required: true,
              type: 'scalar' as const,
              width: 1,
              activeLevel: 'high' as const,
              polarityConfigurable: true,
              description: `Qualifies ${payload.label} at its configured ${payload.qualifierScope}.`,
            },
          ]
        : []),
    ]),
  ];

  const parameters: ProtocolParameterSpec[] = [
    {
      key: 'requestWithdrawalMode',
      label: `${draft.startLabel} withdrawal`,
      type: 'enum',
      required: true,
      default: draft.completionRequired ? 'aborted' : 'complete',
      options: ['complete', 'aborted', 'fail', 'ignore'],
      description: `How to classify ${draft.startLabel} dropping before ${draft.completionLabel}.`,
    },
    {
      key: 'orphanCompletionMode',
      label: `${draft.completionLabel} without ${draft.startLabel}`,
      type: 'enum',
      required: true,
      default: 'fail',
      options: ['fail', 'ignore'],
    },
    {
      key: 'missingCompletionMode',
      label: `${draft.completionLabel} not observed`,
      type: 'enum',
      required: true,
      default: draft.completionRequired ? 'fail' : 'complete',
      options: ['complete', 'aborted', 'fail', 'ignore'],
      description: `How to classify a transaction when ${draft.completionLabel} does not arrive before the timeout.`,
    },
    ...(draft.resetEnabled
      ? [
          {
            key: 'resetPendingMode',
            label: 'Pending transaction during reset',
            type: 'enum' as const,
            required: true,
            default: 'aborted',
            options: ['aborted', 'fail', 'ignore'],
            description: 'How reset classifies a transaction waiting for completion.',
          },
        ]
      : []),
    {
      key: 'maximumOutstanding',
      label: 'Maximum outstanding transactions',
      type: 'integer',
      required: true,
      default: draft.maximumOutstanding,
      min: 1,
      max: 4096,
      description: 'Additional start events beyond this limit are reported as violations.',
    },
    {
      key: 'checkUnknownValues',
      label: 'Check X/Z values',
      type: 'boolean',
      default: true,
      description: 'Report unknown control values and unknown payloads at their sampling point.',
    },
  ];

  const timing: ProtocolParameterSpec[] = [
    {
      key: 'minimumLatency',
      label: `Minimum ${draft.startLabel}-to-${draft.completionLabel} latency`,
      type: 'integer',
      required: true,
      default: draft.minimumLatency,
      min: 0,
      max: 1048576,
      unit: 'cycles',
    },
    {
      key: 'maximumLatency',
      label: `Maximum ${draft.startLabel}-to-${draft.completionLabel} latency`,
      type: 'integer',
      required: true,
      default: draft.maximumLatency,
      min: 0,
      max: 1048576,
      unit: 'cycles',
    },
    {
      key: 'completionPulseWidth',
      label: `${draft.completionLabel} pulse width`,
      type: 'integer',
      required: true,
      default: draft.completionPulseWidth,
      min: 1,
      max: 4096,
      unit: 'cycles',
    },
    ...(draft.requestStyle === 'pulse'
      ? [
          {
            key: 'startPulseWidth',
            label: `${draft.startLabel} pulse width`,
            type: 'integer' as const,
            required: true,
            default: 1,
            min: 1,
            max: 4096,
            unit: 'cycles',
          },
        ]
      : []),
  ];

  const rules: ProtocolRuleSpec[] = [
    {
      id: 'transaction-window',
      description: `${draft.completionLabel} must follow ${draft.startLabel} inside the configured latency window.`,
      severity: 'error',
      appliesTo: [draft.startKey, draft.completionKey, ...payloads.map((entry) => entry.key)],
      check: {
        kind: 'response-window',
        trigger: draft.startKey,
        response: draft.completionKey,
        minimumCyclesParameter: 'minimumLatency',
        maximumCyclesParameter: 'maximumLatency',
        ...(draft.requestStyle === 'hold' ? { cancel: draft.startKey } : {}),
        cancelModeParameter: 'requestWithdrawalMode',
        timeoutModeParameter: 'missingCompletionMode',
        ...(draft.resetEnabled ? { resetModeParameter: 'resetPendingMode' } : {}),
        reportOrphanResponse: true,
        orphanModeParameter: 'orphanCompletionMode',
        maximumOutstandingParameter: 'maximumOutstanding',
        ...(draft.correlationMode === 'id'
          ? { triggerId: draft.triggerIdKey, responseId: draft.responseIdKey }
          : {}),
        recordTransaction: true,
      },
    },
    ...payloads.map(
      (payload): ProtocolRuleSpec => ({
        id: `payload-${protocolSlug(payload.key)}-relationship`,
        description: payloadRelationshipDescription(payload, draft),
        severity: 'error',
        appliesTo: [
          draft.startKey,
          draft.completionKey,
          payload.key,
          ...(payload.qualifierEnabled ? [payload.qualifierKey] : []),
          ...(draft.correlationMode === 'id' ? [draft.triggerIdKey, draft.responseIdKey] : []),
        ],
        check: {
          kind: 'payload-window',
          trigger: draft.startKey,
          signal: payload.key,
          validFrom: payloadEventSpec(payload.validFrom, payload.validFromOffset, draft),
          validUntil: payloadEventSpec(payload.validUntil, payload.validUntilOffset, draft),
          sampleAt: payloadEventSpec(payload.sampleEvent, payload.sampleOffset, draft),
          required: payload.required,
          allowUnknown: payload.unknownPolicy === 'ignore',
          stability: payload.stability,
          format: payload.format,
          maximumOutstandingParameter: 'maximumOutstanding',
          ...(payload.qualifierEnabled
            ? {
                qualifier: payload.qualifierKey,
                qualifierScope: payload.qualifierScope,
              }
            : {}),
          ...(draft.correlationMode === 'id'
            ? { triggerId: draft.triggerIdKey, responseId: draft.responseIdKey }
            : {}),
        },
      }),
    ),
    ...(draft.correlationMode === 'id'
      ? [
          {
            id: 'request-id-known',
            description: `${draft.triggerIdKey} must be known when ${draft.startLabel} is active.`,
            severity: 'error' as const,
            appliesTo: [draft.startKey, draft.triggerIdKey],
            enabledWhen: { parameter: 'checkUnknownValues', equals: true },
            check: {
              kind: 'known-values' as const,
              signals: [draft.triggerIdKey],
              when: draft.startKey,
            },
          },
          {
            id: 'response-id-known',
            description: `${draft.responseIdKey} must be known when ${draft.completionLabel} is active.`,
            severity: 'error' as const,
            appliesTo: [draft.completionKey, draft.responseIdKey],
            enabledWhen: { parameter: 'checkUnknownValues', equals: true },
            check: {
              kind: 'known-values' as const,
              signals: [draft.responseIdKey],
              when: draft.completionKey,
            },
          },
        ]
      : []),
    ...(draft.requestStyle === 'pulse'
      ? [
          {
            id: 'start-pulse-width',
            description: `${draft.startLabel} must use the configured pulse width.`,
            severity: 'error' as const,
            appliesTo: [draft.startKey],
            check: {
              kind: 'minimum-active' as const,
              signal: draft.startKey,
              cyclesParameter: 'startPulseWidth',
              maximumCyclesParameter: 'startPulseWidth',
            },
          },
        ]
      : []),
    {
      id: 'control-values-known',
      description: draft.completionRequired
        ? `${draft.startLabel} and ${draft.completionLabel} must not contain X/Z.`
        : `${draft.startLabel} must not contain X/Z.`,
      severity: 'error',
      appliesTo: draft.completionRequired ? [draft.startKey, draft.completionKey] : [draft.startKey],
      enabledWhen: { parameter: 'checkUnknownValues', equals: true },
      check: {
        kind: 'known-values',
        signals: draft.completionRequired ? [draft.startKey, draft.completionKey] : [draft.startKey],
      },
    },
    {
      id: 'completion-pulse-width',
      description: `${draft.completionLabel} must use the configured pulse width.`,
      severity: 'error',
      appliesTo: [draft.completionKey],
      check: {
        kind: 'minimum-active',
        signal: draft.completionKey,
        cyclesParameter: 'completionPulseWidth',
        maximumCyclesParameter: 'completionPulseWidth',
      },
    },
  ];

  return {
    kind: 'edva-protocol-schema',
    schemaVersion: 1,
    name: draft.name.trim(),
    version: '1.0.0',
    description: draft.description.trim(),
    signals,
    parameters,
    timing,
    rules,
  };
}

export function payloadEventSpec(
  event: PayloadEvent,
  offsetCycles: number,
  draft: HandshakeDraft,
): ProtocolRelativeEventSpec {
  if (event === 'start-fall') return { signal: draft.startKey, edge: 'fall', offsetCycles };
  if (event === 'completion-rise') return { signal: draft.completionKey, edge: 'rise', offsetCycles };
  if (event === 'completion-fall') return { signal: draft.completionKey, edge: 'fall', offsetCycles };
  return { signal: draft.startKey, edge: 'rise', offsetCycles };
}

export function payloadEventLabel(event: PayloadEvent, draft: HandshakeDraft): string {
  if (event === 'start-fall') return `${draft.startLabel} fall`;
  if (event === 'completion-rise') return `${draft.completionLabel} rise`;
  if (event === 'completion-fall') return `${draft.completionLabel} fall`;
  return `${draft.startLabel} rise`;
}

export function payloadRelationshipDescription(payload: PayloadDraft, draft: HandshakeDraft): string {
  const offset = (value: number) => (value ? ` + ${value} cycle${value === 1 ? '' : 's'}` : '');
  return (
    `Sample ${payload.label} at ${payloadEventLabel(payload.sampleEvent, draft)}` +
    `${offset(payload.sampleOffset)}; valid from ${payloadEventLabel(payload.validFrom, draft)}` +
    `${offset(payload.validFromOffset)} through ${payloadEventLabel(payload.validUntil, draft)}` +
    `${offset(payload.validUntilOffset)}${payload.stability === 'window' ? ' and stable for the full window' : ''}` +
    `${payload.qualifierEnabled ? ` while ${payload.qualifierKey} is active at the ${payload.qualifierScope}` : ''}.`
  );
}

/** Draft-level checks, reported before the schema validator ever runs. */
export function validateHandshakeDraft(draft: HandshakeDraft, payloads: readonly PayloadDraft[]): string[] {
  const errors: string[] = [];
  if (!draft.name.trim()) errors.push('Protocol name is required.');
  if (!draft.startLabel.trim()) errors.push('Start signal label is required.');
  if (!draft.completionLabel.trim()) errors.push('Completion signal label is required.');
  if (!KEY_PATTERN.test(draft.startKey)) errors.push('Start key must be a valid schema key.');
  if (!KEY_PATTERN.test(draft.completionKey)) {
    errors.push('Completion key must be a valid schema key.');
  }
  if (draft.startKey === draft.completionKey) {
    errors.push('Start and completion must use different keys.');
  }
  if (!Number.isInteger(draft.minimumLatency) || draft.minimumLatency < 0) {
    errors.push('Minimum latency must be a non-negative whole number.');
  }
  if (!Number.isInteger(draft.maximumLatency) || draft.maximumLatency < draft.minimumLatency) {
    errors.push('Maximum latency must be a whole number not less than minimum latency.');
  }
  if (!Number.isInteger(draft.maximumOutstanding) || draft.maximumOutstanding < 1) {
    errors.push('Maximum outstanding transactions must be at least one.');
  }
  if (!Number.isInteger(draft.completionPulseWidth) || draft.completionPulseWidth < 1) {
    errors.push('Completion pulse width must be at least one cycle.');
  }
  if (draft.correlationMode === 'id') {
    const triggerId = payloads.find((payload) => payload.key === draft.triggerIdKey);
    const responseId = payloads.find((payload) => payload.key === draft.responseIdKey);
    if (!triggerId) errors.push('Select a request ID payload for ID-based matching.');
    if (!responseId) errors.push('Select a response ID payload for ID-based matching.');
    if (triggerId && responseId && triggerId.width !== responseId.width) {
      errors.push('Request ID and response ID must have the same width.');
    }
  }
  const keys = new Set([
    'clock',
    ...(draft.resetEnabled ? ['reset'] : []),
    draft.startKey,
    draft.completionKey,
  ]);
  for (const payload of payloads) {
    if (!KEY_PATTERN.test(payload.key)) errors.push(`${payload.label || 'Payload'} has an invalid key.`);
    else if (keys.has(payload.key)) errors.push(`Signal key ${payload.key} is used more than once.`);
    else keys.add(payload.key);
    if (payload.qualifierEnabled) {
      if (!KEY_PATTERN.test(payload.qualifierKey)) {
        errors.push(`${payload.label || 'Payload'} valid qualifier has an invalid key.`);
      } else if (keys.has(payload.qualifierKey)) {
        errors.push(`Signal key ${payload.qualifierKey} is used more than once.`);
      } else {
        keys.add(payload.qualifierKey);
      }
    }
    if (!payload.label.trim()) errors.push(`${payload.key || 'Payload'} needs a label.`);
    if (!Number.isInteger(payload.width) || payload.width < 1 || payload.width > 4096) {
      errors.push(`${payload.label || payload.key} width must be between 1 and 4096 bits.`);
    }
    for (const [label, offset] of [
      ['valid-from', payload.validFromOffset],
      ['valid-until', payload.validUntilOffset],
      ['sample', payload.sampleOffset],
    ] as const) {
      if (!Number.isInteger(offset) || offset < 0) {
        errors.push(`${payload.label || payload.key} ${label} offset must be a non-negative whole number.`);
      }
    }
    if (payload.validFrom === payload.validUntil && payload.validUntilOffset < payload.validFromOffset) {
      errors.push(`${payload.label || payload.key} validity end cannot be before its start.`);
    }
  }
  return errors;
}
