import { describe, expect, it } from 'vitest';
import {
  DEFAULT_HANDSHAKE_DRAFT,
  buildHandshakeSchema,
  createPayloadDraft,
  payloadEventLabel,
  payloadRelationshipDescription,
  validateHandshakeDraft,
  type HandshakeDraft,
  type PayloadDraft,
} from './customProtocolBuilder';
import { validateProtocolSchema } from './protocolSchema';

const draft = (extra: Partial<HandshakeDraft> = {}): HandshakeDraft => ({
  ...DEFAULT_HANDSHAKE_DRAFT,
  ...extra,
});

const payload = (extra: Partial<PayloadDraft> = {}): PayloadDraft => ({
  ...createPayloadDraft(1),
  ...extra,
});

/**
 * Everything the builder emits has to survive the same validator an uploaded
 * file goes through — otherwise the in-app path could produce schemas the
 * import path would reject.
 */
describe('buildHandshakeSchema', () => {
  it('produces a schema the validator accepts', () => {
    const schema = buildHandshakeSchema(draft(), [payload()]);
    const result = validateProtocolSchema(schema);

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.warnings).toEqual([]);
  });

  it('survives the download and re-import round trip', () => {
    const built = buildHandshakeSchema(draft({ requestStyle: 'pulse' }), [
      payload(),
      payload({
        id: 2,
        key: 'addr',
        label: 'Addr',
        qualifierEnabled: true,
        qualifierKey: 'addr_valid',
      }),
    ]);
    const first = validateProtocolSchema(built);
    expect(first.ok).toBe(true);
    if (!first.ok) return;

    const reimported = validateProtocolSchema(JSON.parse(JSON.stringify(first.schema)));
    expect(reimported.ok).toBe(true);
    if (!reimported.ok) return;
    expect(reimported.schema).toEqual(first.schema);
  });

  it('emits a clock, the two boundaries and one rule per payload', () => {
    const schema = buildHandshakeSchema(draft(), [payload(), payload({ id: 2, key: 'addr', label: 'Addr' })]);

    expect(schema.signals.map((signal) => signal.key)).toEqual([
      'clock',
      'reset',
      'request',
      'grant',
      'payload1',
      'addr',
    ]);
    expect(schema.rules?.map((rule) => rule.id)).toEqual([
      'transaction-window',
      'payload-payload1-relationship',
      'payload-addr-relationship',
      'control-values-known',
      'completion-pulse-width',
    ]);
  });

  it('omits reset and its policy when the draft has no reset', () => {
    const schema = buildHandshakeSchema(draft({ resetEnabled: false }), []);

    expect(schema.signals.some((signal) => signal.role === 'reset')).toBe(false);
    expect(schema.parameters?.some((spec) => spec.key === 'resetPendingMode')).toBe(false);
    const boundary = schema.rules?.[0].check;
    expect(boundary?.kind === 'response-window' && boundary.resetModeParameter).toBeUndefined();
  });

  it('cancels on the start signal only when the request is held', () => {
    const held = buildHandshakeSchema(draft({ requestStyle: 'hold' }), []).rules?.[0].check;
    const pulsed = buildHandshakeSchema(draft({ requestStyle: 'pulse' }), []).rules?.[0].check;

    expect(held?.kind === 'response-window' && held.cancel).toBe('request');
    expect(pulsed?.kind === 'response-window' && pulsed.cancel).toBeUndefined();
  });

  it('adds a pulse-width rule and timing entry for a pulsed request', () => {
    const schema = buildHandshakeSchema(draft({ requestStyle: 'pulse' }), []);

    expect(schema.timing?.map((spec) => spec.key)).toContain('startPulseWidth');
    expect(schema.rules?.map((rule) => rule.id)).toContain('start-pulse-width');
  });

  it('threads the id signals through every rule when correlation is by id', () => {
    const schema = buildHandshakeSchema(
      draft({
        correlationMode: 'id',
        triggerIdKey: 'reqid',
        responseIdKey: 'rspid',
      }),
      [
        payload({
          id: 1,
          key: 'reqid',
          label: 'Request id',
          role: 'id',
          width: 4,
        }),
        payload({
          id: 2,
          key: 'rspid',
          label: 'Response id',
          role: 'id',
          width: 4,
        }),
      ],
    );

    const boundary = schema.rules?.[0].check;
    expect(boundary?.kind === 'response-window' && boundary.triggerId).toBe('reqid');
    expect(boundary?.kind === 'response-window' && boundary.responseId).toBe('rspid');
    expect(schema.rules?.map((rule) => rule.id)).toContain('request-id-known');
    expect(schema.rules?.map((rule) => rule.id)).toContain('response-id-known');
    expect(validateProtocolSchema(schema).ok).toBe(true);
  });

  it('adds a qualifier signal for a payload that needs one', () => {
    const schema = buildHandshakeSchema(draft(), [payload({ qualifierEnabled: true })]);

    expect(schema.signals.map((signal) => signal.key)).toContain('payload1_valid');
    const rule = schema.rules?.find((entry) => entry.id === 'payload-payload1-relationship');
    expect(rule?.check?.kind === 'payload-window' && rule.check.qualifier).toBe('payload1_valid');
    expect(validateProtocolSchema(schema).ok).toBe(true);
  });

  it('maps a one-bit payload to a scalar signal', () => {
    const schema = buildHandshakeSchema(draft(), [payload({ width: 1 })]);
    const spec = schema.signals.find((signal) => signal.key === 'payload1');

    expect(spec?.type).toBe('scalar');
    expect(spec?.width).toBe(1);
  });

  it('relaxes the completion policy when completion is optional', () => {
    const schema = buildHandshakeSchema(draft({ completionRequired: false }), []);
    const missing = schema.parameters?.find((spec) => spec.key === 'missingCompletionMode');

    expect(missing?.default).toBe('complete');
    expect(schema.signals.find((signal) => signal.role === 'grant')?.required).toBe(false);
  });

  it('describes the payload relationship in words the mapping page can show', () => {
    const handshake = draft();
    expect(payloadEventLabel('completion-fall', handshake)).toBe('Grant fall');
    expect(
      payloadRelationshipDescription(
        payload({ label: 'Data', sampleOffset: 2, stability: 'window' }),
        handshake,
      ),
    ).toBe(
      'Sample Data at Request rise + 2 cycles; valid from Request rise through Grant rise and stable for the full window.',
    );
  });
});

describe('validateHandshakeDraft', () => {
  it('accepts the default draft', () => {
    expect(validateHandshakeDraft(draft(), [])).toEqual([]);
  });

  it('rejects invalid keys and duplicate names', () => {
    expect(validateHandshakeDraft(draft({ startKey: '1req' }), [])).toContain(
      'Start key must be a valid schema key.',
    );
    expect(validateHandshakeDraft(draft({ completionKey: 'request' }), [])).toContain(
      'Start and completion must use different keys.',
    );
    expect(validateHandshakeDraft(draft(), [payload({ key: 'clock' })])).toContain(
      'Signal key clock is used more than once.',
    );
    expect(
      validateHandshakeDraft(draft(), [payload({ qualifierEnabled: true, qualifierKey: 'grant' })]),
    ).toContain('Signal key grant is used more than once.');
  });

  it('rejects impossible latencies and widths', () => {
    expect(validateHandshakeDraft(draft({ minimumLatency: 4, maximumLatency: 2 }), [])).toContain(
      'Maximum latency must be a whole number not less than minimum latency.',
    );
    expect(validateHandshakeDraft(draft({ maximumOutstanding: 0 }), [])).toContain(
      'Maximum outstanding transactions must be at least one.',
    );
    expect(validateHandshakeDraft(draft({ completionPulseWidth: 0 }), [])).toContain(
      'Completion pulse width must be at least one cycle.',
    );
    expect(validateHandshakeDraft(draft(), [payload({ width: 0 })])).toContain(
      'Payload 1 width must be between 1 and 4096 bits.',
    );
  });

  it('rejects a validity window that ends before it starts', () => {
    expect(
      validateHandshakeDraft(draft(), [
        payload({
          validFrom: 'start-rise',
          validFromOffset: 3,
          validUntil: 'start-rise',
          validUntilOffset: 1,
        }),
      ]),
    ).toContain('Payload 1 validity end cannot be before its start.');
  });

  it('requires both id payloads for id-based matching', () => {
    const errors = validateHandshakeDraft(draft({ correlationMode: 'id' }), []);

    expect(errors).toContain('Select a request ID payload for ID-based matching.');
    expect(errors).toContain('Select a response ID payload for ID-based matching.');
  });

  it('requires matching id widths', () => {
    const errors = validateHandshakeDraft(
      draft({
        correlationMode: 'id',
        triggerIdKey: 'reqid',
        responseIdKey: 'rspid',
      }),
      [payload({ id: 1, key: 'reqid', width: 4 }), payload({ id: 2, key: 'rspid', width: 8 })],
    );

    expect(errors).toContain('Request ID and response ID must have the same width.');
  });
});
