import { describe, expect, it } from 'vitest';
import { analyzeProtocolMapping, formatCapturedValue } from './protocolAnalysis';
import {
  cyclesParameter,
  enumParameter,
  fixture,
  riseTime,
  scalar,
  schemaOf,
  vector,
} from './__fixtures__/harness';

/**
 * The analyzer is protocol-neutral, so it is tested one rule primitive at a
 * time: each `check.kind` gets the smallest waveform that exercises its pass
 * path and its failure paths.
 */

/* ------------------------------------------------------------------ */
/* response-window                                                     */
/* ------------------------------------------------------------------ */

const responseWindowSchema = (extra: Record<string, unknown> = {}, withCancel = false) =>
  schemaOf(
    [scalar('req', { role: 'request' }), scalar('gnt', { role: 'grant' })],
    [
      {
        id: 'req-to-gnt',
        description: 'Grant follows Request.',
        severity: 'error',
        check: {
          kind: 'response-window',
          trigger: 'req',
          response: 'gnt',
          maximumCyclesParameter: 'maxLatency',
          ...(withCancel ? { cancel: 'req', cancelModeParameter: 'abortMode' } : {}),
          ...extra,
        },
      },
    ],
    [enumParameter('abortMode', ['aborted', 'fail', 'ignore', 'complete'])],
    [cyclesParameter('maxLatency', 4)],
  );

describe('analyzeProtocolMapping — response-window', () => {
  it('passes and reports the latency when the response arrives in the window', () => {
    const { mapping, traces } = fixture(
      responseWindowSchema(),
      { req: ['0', '1', '1', '0', '0'], gnt: ['0', '0', '1', '0', '0'] },
      { maxLatency: 4 },
    );

    const result = analyzeProtocolMapping(mapping, traces);

    expect(result.clockEdges).toBe(5);
    expect(result.findings).toHaveLength(1);
    expect(result.findings[0]).toMatchObject({
      status: 'pass',
      latencyCycles: 1,
      startTime: riseTime(1),
      endTime: riseTime(2),
    });
    expect(result.passed).toBe(1);
  });

  it('fails a response that arrives beyond the maximum latency', () => {
    const { mapping, traces } = fixture(
      responseWindowSchema(),
      {
        req: ['0', '1', '1', '1', '1', '0'],
        gnt: ['0', '0', '0', '1', '0', '0'],
      },
      { maxLatency: 1 },
    );

    const result = analyzeProtocolMapping(mapping, traces);

    expect(result.findings).toHaveLength(1);
    expect(result.findings[0].status).toBe('fail');
    expect(result.findings[0].message).toContain('maximum is 1');
    expect(result.findings[0].latencyCycles).toBe(2);
  });

  it('reports a timeout once the window closes with no response', () => {
    const { mapping, traces } = fixture(
      responseWindowSchema(),
      { req: ['0', '1', '1', '1', '1'], gnt: ['0', '0', '0', '0', '0'] },
      { maxLatency: 1 },
    );

    const result = analyzeProtocolMapping(mapping, traces);

    expect(result.findings).toHaveLength(1);
    expect(result.findings[0]).toMatchObject({
      status: 'fail',
      latencyCycles: null,
    });
    expect(result.findings[0].message).toContain('did not arrive within 1 cycles');
  });

  it('holds the minimum latency before a response may be matched', () => {
    const { mapping, traces } = fixture(
      responseWindowSchema({ minimumCyclesParameter: 'minLatency' }),
      { req: ['0', '1', '1', '0'], gnt: ['0', '1', '0', '0'] },
      { maxLatency: 4, minLatency: 1 },
    );

    const result = analyzeProtocolMapping(mapping, traces);

    // Grant asserts in the same cycle as Request, which the minimum forbids, so
    // the request eventually times out instead of being matched.
    expect(result.findings.every((finding) => finding.status !== 'pass')).toBe(true);
  });

  it('classifies a withdrawn request using the configured cancel mode', () => {
    const waves = {
      req: ['0', '1', '1', '0', '0'],
      gnt: ['0', '0', '0', '0', '0'],
    };

    const aborted = fixture(responseWindowSchema({}, true), waves, {
      maxLatency: 10,
      abortMode: 'aborted',
    });
    const abortedResult = analyzeProtocolMapping(aborted.mapping, aborted.traces);
    expect(abortedResult.findings).toHaveLength(1);
    expect(abortedResult.findings[0].status).toBe('aborted');
    expect(abortedResult.findings[0].message).toContain('was withdrawn before');
    expect(abortedResult.aborted).toBe(1);

    const ignored = fixture(responseWindowSchema({}, true), waves, {
      maxLatency: 10,
      abortMode: 'ignore',
    });
    expect(analyzeProtocolMapping(ignored.mapping, ignored.traces).findings).toHaveLength(0);

    const failed = fixture(responseWindowSchema({}, true), waves, {
      maxLatency: 10,
      abortMode: 'fail',
    });
    expect(analyzeProtocolMapping(failed.mapping, failed.traces).findings[0].status).toBe('fail');
  });

  it('reports an orphan response only when the schema asks for it', () => {
    const waves = { req: ['0', '0', '0'], gnt: ['0', '1', '0'] };

    const silent = fixture(responseWindowSchema(), waves, { maxLatency: 4 });
    expect(analyzeProtocolMapping(silent.mapping, silent.traces).findings).toHaveLength(0);

    const reported = fixture(responseWindowSchema({ reportOrphanResponse: true }), waves, {
      maxLatency: 4,
    });
    const result = analyzeProtocolMapping(reported.mapping, reported.traces);
    expect(result.findings).toHaveLength(1);
    expect(result.findings[0].message).toContain('without an eligible req');
  });

  it('caps outstanding transactions', () => {
    const { mapping, traces } = fixture(
      responseWindowSchema({ maximumOutstanding: 1 }),
      {
        req: ['0', '1', '0', '1', '0', '0'],
        gnt: ['0', '0', '0', '0', '0', '0'],
      },
      { maxLatency: 10 },
    );

    const result = analyzeProtocolMapping(mapping, traces);

    expect(result.findings.some((finding) => finding.message.includes('maximum 1 outstanding'))).toBe(true);
  });

  it('matches responses to requests by id when they arrive out of order', () => {
    const schema = schemaOf(
      [
        scalar('req', { role: 'request' }),
        scalar('gnt', { role: 'grant' }),
        vector('reqid', 2, { role: 'id' }),
        vector('rspid', 2, { role: 'id' }),
      ],
      [
        {
          id: 'req-to-gnt',
          description: 'Grant follows Request.',
          severity: 'error',
          check: {
            kind: 'response-window',
            trigger: 'req',
            response: 'gnt',
            maximumCyclesParameter: 'maxLatency',
            triggerId: 'reqid',
            responseId: 'rspid',
          },
        },
      ],
      [],
      [cyclesParameter('maxLatency', 10)],
    );

    const { mapping, traces } = fixture(
      schema,
      {
        req: ['0', '1', '0', '1', '0', '0', '0', '0'],
        reqid: ['00', '01', '01', '10', '10', '10', '10', '10'],
        gnt: ['0', '0', '0', '0', '0', '1', '0', '1'],
        rspid: ['00', '00', '00', '00', '00', '10', '10', '01'],
      },
      { maxLatency: 10 },
    );

    const result = analyzeProtocolMapping(mapping, traces);

    expect(result.findings.map((finding) => finding.startTime)).toEqual([riseTime(3), riseTime(1)]);
    expect(result.findings.map((finding) => finding.latencyCycles)).toEqual([2, 6]);
  });

  it('aborts pending transactions on reset without blaming the design', () => {
    const schema = schemaOf(
      [
        scalar('rst', { role: 'reset' }),
        scalar('req', { role: 'request' }),
        scalar('gnt', { role: 'grant' }),
      ],
      [
        {
          id: 'req-to-gnt',
          description: 'Grant follows Request.',
          severity: 'error',
          check: {
            kind: 'response-window',
            trigger: 'req',
            response: 'gnt',
            maximumCyclesParameter: 'maxLatency',
            resetModeParameter: 'resetMode',
          },
        },
      ],
      [enumParameter('resetMode', ['aborted', 'fail', 'ignore'])],
      [cyclesParameter('maxLatency', 10)],
    );

    const { mapping, traces } = fixture(
      schema,
      {
        rst: ['0', '0', '0', '1'],
        req: ['0', '1', '1', '1'],
        gnt: ['0', '0', '0', '0'],
      },
      { maxLatency: 10, resetMode: 'aborted' },
    );

    const result = analyzeProtocolMapping(mapping, traces);

    expect(result.findings).toHaveLength(1);
    expect(result.findings[0].status).toBe('aborted');
    expect(result.findings[0].message).toContain('Reset aborted');
  });

  it('captures payload values into the finding and the transaction record', () => {
    const schema = schemaOf(
      [scalar('req', { role: 'request' }), scalar('gnt', { role: 'grant' }), vector('data', 4)],
      [
        {
          id: 'req-to-gnt',
          description: 'Grant follows Request.',
          severity: 'error',
          check: {
            kind: 'response-window',
            trigger: 'req',
            response: 'gnt',
            maximumCyclesParameter: 'maxLatency',
            recordTransaction: true,
            captures: [{ signal: 'data', at: 'response', format: 'hex' }],
          },
        },
      ],
      [],
      [cyclesParameter('maxLatency', 4)],
    );

    const { mapping, traces } = fixture(
      schema,
      {
        req: ['0', '1', '1', '0'],
        gnt: ['0', '0', '1', '0'],
        data: ['0000', '1010', '1011', '0000'],
      },
      { maxLatency: 4 },
    );

    const result = analyzeProtocolMapping(mapping, traces);

    expect(result.findings[0].payload).toEqual({ data: '0xB' });
    expect(result.transactions).toHaveLength(1);
    expect(result.transactions[0]).toMatchObject({
      transactionId: 1,
      status: 'completed',
      payload: { data: '0xB' },
      violations: [],
    });
  });
});

/* ------------------------------------------------------------------ */
/* minimum-active                                                      */
/* ------------------------------------------------------------------ */

describe('analyzeProtocolMapping — minimum-active', () => {
  const schema = schemaOf(
    [scalar('gnt', { role: 'grant' })],
    [
      {
        id: 'gnt-width',
        description: 'Grant pulse width.',
        severity: 'error',
        check: {
          kind: 'minimum-active',
          signal: 'gnt',
          cyclesParameter: 'pulse',
          maximumCyclesParameter: 'pulse',
        },
      },
    ],
    [],
    [cyclesParameter('pulse', 1)],
  );

  it('accepts a pulse of exactly the configured width', () => {
    const { mapping, traces } = fixture(schema, { gnt: ['0', '1', '0', '0'] }, { pulse: 1 });
    const result = analyzeProtocolMapping(mapping, traces);

    expect(result.findings).toHaveLength(1);
    expect(result.findings[0]).toMatchObject({
      status: 'pass',
      latencyCycles: 1,
    });
  });

  it('rejects a pulse that is too wide, naming the expected range', () => {
    const { mapping, traces } = fixture(schema, { gnt: ['0', '1', '1', '0'] }, { pulse: 1 });
    const result = analyzeProtocolMapping(mapping, traces);

    expect(result.findings[0].status).toBe('fail');
    expect(result.findings[0].message).toContain('pulse was 2 cycles; expected 1–1');
  });
});

/* ------------------------------------------------------------------ */
/* stable-window                                                       */
/* ------------------------------------------------------------------ */

describe('analyzeProtocolMapping — stable-window', () => {
  const schema = schemaOf(
    [scalar('req', { role: 'request' }), scalar('gnt', { role: 'grant' }), vector('data', 4)],
    [
      {
        id: 'data-stable',
        description: 'Data holds until Grant.',
        severity: 'error',
        check: {
          kind: 'stable-window',
          trigger: 'req',
          response: 'gnt',
          signals: ['data'],
          cancel: 'req',
        },
      },
    ],
  );

  it('passes when the tracked signals hold their value', () => {
    const { mapping, traces } = fixture(schema, {
      req: ['0', '1', '1', '1', '0'],
      gnt: ['0', '0', '0', '1', '0'],
      data: ['0000', '0011', '0011', '0011', '0000'],
    });

    const result = analyzeProtocolMapping(mapping, traces);

    expect(result.findings).toHaveLength(1);
    expect(result.findings[0]).toMatchObject({
      status: 'pass',
      latencyCycles: 2,
    });
    expect(result.findings[0].message).toContain('remained stable');
  });

  it('names the signal that moved inside the window', () => {
    const { mapping, traces } = fixture(schema, {
      req: ['0', '1', '1', '1', '0'],
      gnt: ['0', '0', '0', '1', '0'],
      data: ['0000', '0011', '0011', '0101', '0000'],
    });

    const result = analyzeProtocolMapping(mapping, traces);

    expect(result.findings[0].status).toBe('fail');
    expect(result.findings[0].message).toBe('data changed before gnt.');
  });
});

/* ------------------------------------------------------------------ */
/* value-operation                                                     */
/* ------------------------------------------------------------------ */

describe('analyzeProtocolMapping — value-operation', () => {
  const schema = schemaOf(
    [
      scalar('req', { role: 'request' }),
      scalar('vld', { role: 'valid' }),
      vector('a', 4),
      vector('b', 4),
      vector('r', 5),
    ],
    [
      {
        id: 'sum',
        description: 'Result is the sum.',
        severity: 'error',
        check: {
          kind: 'value-operation',
          trigger: 'req',
          response: 'vld',
          inputs: ['a', 'b'],
          output: 'r',
          operation: 'add',
        },
      },
    ],
  );

  const waves = (result: string) => ({
    req: ['0', '1', '0', '0'],
    a: ['0000', '0011', '0011', '0011'],
    b: ['0000', '0101', '0101', '0101'],
    vld: ['0', '0', '1', '0'],
    r: ['00000', '00000', result, '00000'],
  });

  it('compares the captured operands against the sampled output', () => {
    const { mapping, traces } = fixture(schema, waves('01000'));
    const result = analyzeProtocolMapping(mapping, traces);

    expect(result.findings).toHaveLength(1);
    expect(result.findings[0].status).toBe('pass');
    expect(result.findings[0].message).toContain('output = 0x8 (8)');
  });

  it('reports the expected and observed values on a mismatch', () => {
    const { mapping, traces } = fixture(schema, waves('01001'));
    const result = analyzeProtocolMapping(mapping, traces);

    expect(result.findings[0].status).toBe('fail');
    expect(result.findings[0].message).toBe('Data relationship failed: expected 0x8 (8), observed 0x9 (9).');
  });

  it('is inconclusive rather than wrong when an operand is unknown', () => {
    const { mapping, traces } = fixture(schema, {
      ...waves('01000'),
      a: ['0000', '00x1', '00x1', '00x1'],
    });
    const result = analyzeProtocolMapping(mapping, traces);

    expect(result.findings[0].status).toBe('fail');
    expect(result.findings[0].message).toContain('inconclusive');
  });
});

/* ------------------------------------------------------------------ */
/* known-values                                                        */
/* ------------------------------------------------------------------ */

describe('analyzeProtocolMapping — known-values', () => {
  it('reports each run of unknown values once', () => {
    const schema = schemaOf(
      [scalar('req', { role: 'request' })],
      [
        {
          id: 'req-known',
          description: 'Request must be known.',
          severity: 'error',
          check: { kind: 'known-values', signals: ['req'] },
        },
      ],
    );

    const { mapping, traces } = fixture(schema, {
      req: ['0', 'x', 'x', '0', 'x'],
    });
    const result = analyzeProtocolMapping(mapping, traces);

    expect(result.findings.map((finding) => finding.startTime)).toEqual([riseTime(1), riseTime(4)]);
    expect(result.findings[0].message).toContain('req contains X/Z');
  });

  it('checks only while the qualifier is active', () => {
    const schema = schemaOf(
      [scalar('en', { role: 'enable' }), vector('id', 2, { role: 'id' })],
      [
        {
          id: 'id-known',
          description: 'Id must be known while enabled.',
          severity: 'error',
          check: { kind: 'known-values', signals: ['id'], when: 'en' },
        },
      ],
    );

    const { mapping, traces } = fixture(schema, {
      en: ['0', '0', '1', '0'],
      id: ['xx', 'xx', '01', 'xx'],
    });

    expect(analyzeProtocolMapping(mapping, traces).findings).toHaveLength(0);
  });
});

/* ------------------------------------------------------------------ */
/* requires-active                                                     */
/* ------------------------------------------------------------------ */

describe('analyzeProtocolMapping — requires-active', () => {
  it('reports each entry into the violating state', () => {
    const schema = schemaOf(
      [scalar('vld', { role: 'valid' }), scalar('rdy', { role: 'ready' })],
      [
        {
          id: 'valid-needs-ready',
          description: 'Valid requires Ready.',
          severity: 'error',
          check: { kind: 'requires-active', signal: 'vld', requires: 'rdy' },
        },
      ],
    );

    const { mapping, traces } = fixture(schema, {
      vld: ['0', '1', '1', '0', '1'],
      rdy: ['0', '0', '1', '0', '0'],
    });

    const result = analyzeProtocolMapping(mapping, traces);

    expect(result.findings.map((finding) => finding.startTime)).toEqual([riseTime(1), riseTime(4)]);
    expect(result.findings[0].message).toBe('vld is active while rdy is inactive.');
  });
});

/* ------------------------------------------------------------------ */
/* payload-window                                                      */
/* ------------------------------------------------------------------ */

describe('analyzeProtocolMapping — payload-window', () => {
  const payloadSchema = (extra: Record<string, unknown> = {}) =>
    schemaOf(
      [
        scalar('start', { role: 'request' }),
        scalar('done', { role: 'grant' }),
        scalar('dvalid', { role: 'valid', required: false }),
        vector('data', 4),
      ],
      [
        {
          id: 'data-window',
          description: 'Data is sampled at done.',
          severity: 'error',
          check: {
            kind: 'payload-window',
            trigger: 'start',
            signal: 'data',
            validFrom: { signal: 'start', edge: 'rise' },
            validUntil: { signal: 'done', edge: 'rise' },
            sampleAt: { signal: 'done', edge: 'rise' },
            stability: 'window',
            format: 'hex',
            ...extra,
          },
        },
      ],
    );

  it('passes and formats the sampled value', () => {
    const { mapping, traces } = fixture(payloadSchema(), {
      start: ['0', '1', '0', '0', '0'],
      done: ['0', '0', '0', '1', '0'],
      dvalid: ['1', '1', '1', '1', '1'],
      data: ['0000', '0011', '0011', '0011', '1111'],
    });

    const result = analyzeProtocolMapping(mapping, traces);

    expect(result.findings).toHaveLength(1);
    expect(result.findings[0]).toMatchObject({
      status: 'pass',
      latencyCycles: 2,
      payload: { data: '0x3' },
    });
  });

  it('fails when the payload moves inside its validity window', () => {
    const { mapping, traces } = fixture(payloadSchema(), {
      start: ['0', '1', '0', '0', '0'],
      done: ['0', '0', '0', '1', '0'],
      dvalid: ['1', '1', '1', '1', '1'],
      data: ['0000', '0011', '0101', '0101', '0000'],
    });

    const result = analyzeProtocolMapping(mapping, traces);

    expect(result.findings[0].status).toBe('fail');
    expect(result.findings[0].message).toContain('changed inside its configured validity window');
  });

  it('fails on X/Z at the sampling point unless the schema allows it', () => {
    const waves = {
      start: ['0', '1', '0', '0', '0'],
      done: ['0', '0', '0', '1', '0'],
      dvalid: ['1', '1', '1', '1', '1'],
      data: ['0000', 'xxxx', 'xxxx', 'xxxx', '0000'],
    };

    const strict = fixture(payloadSchema(), waves);
    const strictResult = analyzeProtocolMapping(strict.mapping, strict.traces);
    expect(strictResult.findings[0].status).toBe('fail');
    expect(strictResult.findings[0].message).toContain('contains X/Z');
    expect(strictResult.findings[0].payload).toEqual({ data: 'XXXX' });

    const lenient = fixture(payloadSchema({ allowUnknown: true }), waves);
    expect(analyzeProtocolMapping(lenient.mapping, lenient.traces).findings[0].status).toBe('pass');
  });

  it('fails when the validity qualifier is inactive at the sample', () => {
    const { mapping, traces } = fixture(payloadSchema({ qualifier: 'dvalid', qualifierScope: 'sample' }), {
      start: ['0', '1', '0', '0', '0'],
      done: ['0', '0', '0', '1', '0'],
      dvalid: ['1', '1', '1', '0', '1'],
      data: ['0000', '0011', '0011', '0011', '0000'],
    });

    const result = analyzeProtocolMapping(mapping, traces);

    expect(result.findings[0].status).toBe('fail');
    expect(result.findings[0].message).toContain('dvalid was inactive');
  });

  it('reports a window that never completed', () => {
    const { mapping, traces } = fixture(payloadSchema(), {
      start: ['0', '1', '0', '0'],
      done: ['0', '0', '0', '0'],
      dvalid: ['1', '1', '1', '1'],
      data: ['0000', '0011', '0011', '0011'],
    });

    const result = analyzeProtocolMapping(mapping, traces);

    expect(result.findings).toHaveLength(1);
    expect(result.findings[0].message).toContain('event window was not completed');
  });

  it('honours a non-zero sample offset', () => {
    const { mapping, traces } = fixture(
      payloadSchema({
        validUntil: { signal: 'done', edge: 'rise', offsetCycles: 1 },
        sampleAt: { signal: 'done', edge: 'rise', offsetCycles: 1 },
        stability: 'sample',
      }),
      {
        start: ['0', '1', '0', '0', '0', '0'],
        done: ['0', '0', '0', '1', '0', '0'],
        dvalid: ['1', '1', '1', '1', '1', '1'],
        data: ['0000', '0011', '0011', '0011', '0111', '0000'],
      },
    );

    const result = analyzeProtocolMapping(mapping, traces);

    expect(result.findings).toHaveLength(1);
    expect(result.findings[0]).toMatchObject({
      status: 'pass',
      payload: { data: '0x7' },
    });
  });
});

/* ------------------------------------------------------------------ */
/* transactions, gating and formatting                                 */
/* ------------------------------------------------------------------ */

describe('analyzeProtocolMapping — transactions and gating', () => {
  it('attaches same-cycle violations to the transaction that owns them', () => {
    const schema = schemaOf(
      [scalar('req', { role: 'request' }), scalar('gnt', { role: 'grant' }), vector('data', 4)],
      [
        {
          id: 'boundary',
          description: 'Grant follows Request.',
          severity: 'error',
          check: {
            kind: 'response-window',
            trigger: 'req',
            response: 'gnt',
            maximumCycles: 4,
            recordTransaction: true,
          },
        },
        {
          id: 'data-stable',
          description: 'Data holds until Grant.',
          severity: 'error',
          check: {
            kind: 'stable-window',
            trigger: 'req',
            response: 'gnt',
            signals: ['data'],
          },
        },
      ],
    );

    const { mapping, traces } = fixture(schema, {
      req: ['0', '1', '1', '1', '0'],
      gnt: ['0', '0', '0', '1', '0'],
      data: ['0000', '0011', '0011', '0101', '0000'],
    });

    const result = analyzeProtocolMapping(mapping, traces);

    expect(result.transactions).toHaveLength(1);
    expect(result.transactions[0].status).toBe('failed');
    expect(result.transactions[0].violations.map((violation) => violation.ruleId)).toEqual(['data-stable']);
  });

  it('marks an unanswered recorded transaction as a timeout', () => {
    const schema = schemaOf(
      [scalar('req', { role: 'request' }), scalar('gnt', { role: 'grant' })],
      [
        {
          id: 'boundary',
          description: 'Grant follows Request.',
          severity: 'error',
          check: {
            kind: 'response-window',
            trigger: 'req',
            response: 'gnt',
            maximumCycles: 1,
            recordTransaction: true,
          },
        },
      ],
    );

    const { mapping, traces } = fixture(schema, {
      req: ['0', '1', '1', '1'],
      gnt: ['0', '0', '0', '0'],
    });

    expect(analyzeProtocolMapping(mapping, traces).transactions[0].status).toBe('timeout');
  });

  it('skips rules whose parameter gate is off, and width-relation entirely', () => {
    const schema = schemaOf(
      [scalar('req', { role: 'request' }), vector('a', 4), vector('r', 5)],
      [
        {
          id: 'gated',
          description: 'Request must be known.',
          severity: 'error',
          enabledWhen: { parameter: 'checkUnknown', equals: true },
          check: { kind: 'known-values', signals: ['req'] },
        },
        {
          id: 'widths',
          description: 'Result is one bit wider.',
          severity: 'error',
          check: {
            kind: 'width-relation',
            base: 'a',
            related: [{ signal: 'r', offset: 1 }],
          },
        },
      ],
      [
        {
          key: 'checkUnknown',
          label: 'checkUnknown',
          type: 'boolean',
          default: true,
        },
      ],
    );

    const waves = {
      req: ['0', 'x', 'x'],
      a: ['0000', '0000', '0000'],
      r: ['00000', '00000', '00000'],
    };

    const on = fixture(schema, waves, { checkUnknown: true });
    expect(analyzeProtocolMapping(on.mapping, on.traces).findings).toHaveLength(1);

    const off = fixture(schema, waves, { checkUnknown: false });
    expect(analyzeProtocolMapping(off.mapping, off.traces).findings).toHaveLength(0);
  });

  it('returns no samples when the clock is unmapped', () => {
    const schema = schemaOf(
      [scalar('req', { role: 'request' })],
      [
        {
          id: 'req-known',
          description: 'Request must be known.',
          severity: 'error',
          check: { kind: 'known-values', signals: ['req'] },
        },
      ],
    );
    const { mapping, traces } = fixture(schema, { req: ['0', 'x'] });
    const unmapped = {
      ...mapping,
      signals: {
        ...mapping.signals,
        clk: { ...mapping.signals.clk, signalId: null },
      },
    };

    const result = analyzeProtocolMapping(unmapped, traces);

    expect(result.clockEdges).toBe(0);
    expect(result.findings).toHaveLength(0);
  });

  it('samples on the falling edge when the clock is active-low', () => {
    const schema = schemaOf(
      [scalar('req', { role: 'request' })],
      [
        {
          id: 'req-known',
          description: 'Request must be known.',
          severity: 'error',
          check: { kind: 'known-values', signals: ['req'] },
        },
      ],
    );
    const { mapping, traces } = fixture(schema, { req: ['0', '0', '0'] });
    const inverted = {
      ...mapping,
      signals: {
        ...mapping.signals,
        clk: { ...mapping.signals.clk, activeLevel: 'low' as const },
      },
    };

    // Three rises produce three falls, plus the '0' the trace opens with.
    expect(analyzeProtocolMapping(inverted, traces).clockEdges).toBe(4);
  });
});

describe('formatCapturedValue', () => {
  it('formats known values in every supported radix', () => {
    expect(formatCapturedValue('1011', 'hex')).toBe('0xB');
    expect(formatCapturedValue('1011', 'decimal')).toBe('11');
    expect(formatCapturedValue('1011', 'binary')).toBe('0b1011');
    expect(formatCapturedValue('1011', 'signed', 4)).toBe('-5');
    expect(formatCapturedValue('0011', 'signed', 4)).toBe('3');
  });

  it('passes unknown values through, uppercased', () => {
    expect(formatCapturedValue('10x1', 'hex')).toBe('10X1');
    expect(formatCapturedValue('zzzz', 'decimal')).toBe('ZZZZ');
  });
});
