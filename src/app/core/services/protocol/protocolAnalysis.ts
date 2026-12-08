import type { VcdRangeResult } from '../../domain/models/vcd';
import type {
  ProtocolAnalysisFinding,
  ProtocolAnalysisResult,
  ProtocolDisplayFormat,
  ProtocolMappingFile,
  ProtocolPayloadCaptureSpec,
  ProtocolRelativeEventSpec,
  ProtocolRuleCondition,
  ProtocolRuleSpec,
  ProtocolTransactionRecord,
} from '../../domain/models/protocol';

/**
 * `signalId` → exact `[time, value]` changes.
 *
 * The analyzer needs `VcdEnginePort.trace()`, never `range()`: decimation drops
 * changes between pixel buckets, and a dropped handshake edge silently changes
 * the verdict.
 */
export type ProtocolTraceMap = VcdRangeResult;

interface Sample {
  time: bigint;
  active: Readonly<Record<string, boolean>>;
  values: Readonly<Record<string, string>>;
  reset: boolean;
}

interface StableWindow {
  start: number;
  values: Readonly<Record<string, string>>;
  changed: Set<string>;
}

interface ValueWindow {
  start: number;
  inputs: readonly string[];
}

interface ResponseWindow {
  start: number;
  triggerValues: Readonly<Record<string, string>>;
  triggerIdValue?: string;
}

interface PayloadRelationWindow {
  start: number;
  anchors: Map<string, number>;
  baseline: string | null;
  sampledValue: string | null;
  changed: boolean;
  qualifierInactive: boolean;
  triggerIdValue?: string;
}

/**
 * Evaluates protocol-neutral rule primitives at the mapped clock's active edge.
 *
 * A schema composes these primitives into Request/Grant/Valid, FIFO, APB or a
 * custom transaction without the analyzer ever branching on a protocol name.
 */
export function analyzeProtocolMapping(
  mapping: ProtocolMappingFile,
  traces: ProtocolTraceMap,
): ProtocolAnalysisResult {
  const samples = clockSamples(mapping, traces);
  const findings = (mapping.protocol.rules ?? []).flatMap((rule) =>
    rule.check && rule.check.kind !== 'width-relation' && ruleEnabled(mapping, rule.enabledWhen)
      ? evaluateRule(mapping, rule, samples)
      : [],
  );
  const transactions = transactionRecords(mapping, findings);
  return {
    protocolName: mapping.protocol.name,
    clockEdges: samples.length,
    transactions,
    findings,
    passed: findings.filter((finding) => finding.status === 'pass').length,
    failed: findings.filter((finding) => finding.status === 'fail').length,
    aborted: findings.filter((finding) => finding.status === 'aborted').length,
  };
}

function transactionRecords(
  mapping: ProtocolMappingFile,
  findings: readonly ProtocolAnalysisFinding[],
): ProtocolTransactionRecord[] {
  const boundaryRules = new Set(
    (mapping.protocol.rules ?? [])
      .filter(
        (rule) =>
          rule.check?.kind === 'response-window' &&
          rule.check.recordTransaction &&
          ruleEnabled(mapping, rule.enabledWhen),
      )
      .map((rule) => rule.id),
  );
  return findings
    .filter((finding) => boundaryRules.has(finding.ruleId))
    .map((boundary, index) => {
      const transactionFindings = findings.filter(
        (finding) => finding !== boundary && finding.startTime === boundary.startTime,
      );
      const related = transactionFindings.filter((finding) => finding.status === 'fail');
      const timeout =
        boundary.status === 'fail' &&
        /did not arrive|not observed before the capture ended/i.test(boundary.message);
      return {
        transactionId: index + 1,
        startTime: boundary.startTime,
        endTime: boundary.endTime,
        latencyCycles: boundary.latencyCycles,
        status:
          boundary.status === 'aborted'
            ? 'aborted'
            : timeout
              ? 'timeout'
              : related.length
                ? 'failed'
                : 'completed',
        payload: Object.assign(
          {},
          boundary.payload ?? {},
          ...transactionFindings.map((finding) => finding.payload ?? {}),
        ) as Record<string, string>,
        violations: related.map((finding) => ({
          ruleId: finding.ruleId,
          severity: finding.severity,
          time: finding.startTime,
          message: finding.message,
        })),
      };
    });
}

/**
 * One sample per active clock edge, carrying every mapped signal's value.
 *
 * Per-signal cursors advance monotonically with the edge list, so building the
 * sample table costs one pass over each trace rather than a binary search per
 * signal per edge.
 */
function clockSamples(mapping: ProtocolMappingFile, traces: ProtocolTraceMap): Sample[] {
  const clockSpec = mapping.protocol.signals.find((signal) => signal.role === 'clock');
  const clockBinding = clockSpec ? mapping.signals[clockSpec.key] : undefined;
  const clockSignalId = clockBinding?.signalId ?? null;
  if (!clockSpec || !clockBinding || clockSignalId === null) return [];
  const clockTrace = traces[clockSignalId] ?? [];
  const activeClock = clockBinding.activeLevel === 'low' ? '0' : '1';
  const edges = clockTrace.filter((entry, index) => {
    const value = normalizedBit(entry[1]);
    const previous = index ? normalizedBit(clockTrace[index - 1][1]) : null;
    return value === activeClock && previous !== activeClock;
  });
  const cursors = new Map<number, number>();
  const samples: Sample[] = [];
  const resetSpec = mapping.protocol.signals.find((signal) => signal.role === 'reset');
  for (const [timeText] of edges) {
    const time = BigInt(timeText);
    const active: Record<string, boolean> = {};
    const values: Record<string, string> = {};
    for (const spec of mapping.protocol.signals) {
      const binding = mapping.signals[spec.key];
      const signalId = binding?.signalId ?? null;
      if (signalId === null) continue;
      const trace = traces[signalId] ?? [];
      let cursor = cursors.get(signalId) ?? 0;
      while (cursor + 1 < trace.length && BigInt(trace[cursor + 1][0]) <= time) cursor += 1;
      cursors.set(signalId, cursor);
      const value = trace.length && BigInt(trace[cursor][0]) <= time ? trace[cursor][1] : 'x';
      values[spec.key] = normalizeValue(value, binding.width ?? 1);
      active[spec.key] = normalizedBit(value) === (binding.activeLevel === 'low' ? '0' : '1');
    }
    samples.push({
      time,
      active,
      values,
      reset: Boolean(resetSpec && active[resetSpec.key]),
    });
  }
  return samples;
}

function evaluateRule(
  mapping: ProtocolMappingFile,
  rule: ProtocolRuleSpec,
  samples: readonly Sample[],
): ProtocolAnalysisFinding[] {
  const check = rule.check;
  if (!check) return [];
  if (check.kind === 'requires-active') {
    const findings: ProtocolAnalysisFinding[] = [];
    let failing = false;
    for (const sample of samples) {
      if (sample.reset) {
        failing = false;
        continue;
      }
      const violates = Boolean(sample.active[check.signal]) && !sample.active[check.requires];
      if (violates && !failing) {
        findings.push(
          finding(
            rule,
            'fail',
            sample.time,
            null,
            null,
            `${check.signal} is active while ${check.requires} is inactive.`,
          ),
        );
      }
      failing = violates;
    }
    return findings;
  }
  if (check.kind === 'minimum-active') return evaluateActiveWidth(mapping, rule, samples);
  if (check.kind === 'response-window') return evaluateResponseWindow(mapping, rule, samples);
  if (check.kind === 'stable-window') return evaluateStableWindow(rule, samples);
  if (check.kind === 'value-operation') return evaluateValueOperation(mapping, rule, samples);
  if (check.kind === 'known-values') return evaluateKnownValues(rule, samples);
  if (check.kind === 'payload-window') return evaluatePayloadWindow(mapping, rule, samples);
  return [];
}

function evaluateKnownValues(rule: ProtocolRuleSpec, samples: readonly Sample[]): ProtocolAnalysisFinding[] {
  const check = rule.check;
  if (check?.kind !== 'known-values') return [];
  const findings: ProtocolAnalysisFinding[] = [];
  let previousUnknown = '';
  for (const sample of samples) {
    if (sample.reset || (check.when && !sample.active[check.when])) {
      previousUnknown = '';
      continue;
    }
    const unknown = check.signals.filter((key) => /[xz]/i.test(sample.values[key] ?? 'x'));
    const signature = unknown.join('\0');
    if (unknown.length && signature !== previousUnknown) {
      findings.push(
        finding(
          rule,
          'fail',
          sample.time,
          null,
          null,
          `${unknown.join(', ')} ${unknown.length === 1 ? 'contains' : 'contain'} X/Z at the sampling edge.`,
        ),
      );
    }
    previousUnknown = signature;
  }
  return findings;
}

/**
 * One payload's sampling point and its validity window.
 *
 * Windows are anchored on named signal edges rather than on cycle counts, so a
 * schema can say "sample at Grant rise + 1" without knowing the latency.
 */
function evaluatePayloadWindow(
  mapping: ProtocolMappingFile,
  rule: ProtocolRuleSpec,
  samples: readonly Sample[],
): ProtocolAnalysisFinding[] {
  const check = rule.check;
  if (check?.kind !== 'payload-window') return [];
  if (check.required === false && (mapping.signals[check.signal]?.signalId ?? null) === null) return [];
  const eventSpecs = [check.validFrom, check.validUntil, check.sampleAt];
  const eventKeys = new Set(eventSpecs.map((event) => relativeEventKey(event.signal, event.edge)));
  eventKeys.add(relativeEventKey(check.trigger, 'rise'));
  const signals = new Set([...eventSpecs.map((event) => event.signal), check.trigger]);
  const previous = new Map<string, boolean>();
  const windows: PayloadRelationWindow[] = [];
  const findings: ProtocolAnalysisFinding[] = [];
  const maximumOutstanding = Math.max(
    1,
    check.maximumOutstandingParameter
      ? numericParameter(mapping, check.maximumOutstandingParameter)
      : (check.maximumOutstanding ?? Number.POSITIVE_INFINITY),
  );

  for (let index = 0; index < samples.length; index += 1) {
    const sample = samples[index];
    if (sample.reset) {
      windows.length = 0;
      previous.clear();
      continue;
    }
    const occurred = new Set<string>();
    for (const signal of signals) {
      const active = Boolean(sample.active[signal]);
      const before = previous.get(signal) ?? false;
      if (active && !before) occurred.add(relativeEventKey(signal, 'rise'));
      if (!active && before) occurred.add(relativeEventKey(signal, 'fall'));
      previous.set(signal, active);
    }

    const triggerKey = relativeEventKey(check.trigger, 'rise');
    if (occurred.has(triggerKey)) {
      if (windows.length >= maximumOutstanding) {
        findings.push(
          finding(
            rule,
            'fail',
            sample.time,
            null,
            null,
            `${check.trigger} exceeded the maximum ${maximumOutstanding} payload windows.`,
          ),
        );
      } else {
        windows.push({
          start: index,
          anchors: new Map([[triggerKey, index]]),
          baseline: null,
          sampledValue: null,
          changed: false,
          qualifierInactive: false,
          triggerIdValue: check.triggerId ? (sample.values[check.triggerId] ?? 'x') : undefined,
        });
      }
    }

    for (const eventKey of occurred) {
      if (!eventKeys.has(eventKey) || eventKey === triggerKey) continue;
      const eventSignal = eventKey.slice(0, eventKey.lastIndexOf(':'));
      const idKey = eventSignal === check.trigger ? check.triggerId : check.responseId;
      const observedId = check.triggerId && idKey ? (sample.values[idKey] ?? 'x') : undefined;
      const target = windows.find(
        (window) =>
          !window.anchors.has(eventKey) &&
          (observedId === undefined || (!/[xz]/i.test(observedId) && window.triggerIdValue === observedId)),
      );
      if (target) target.anchors.set(eventKey, index);
    }

    for (let position = windows.length - 1; position >= 0; position -= 1) {
      const window = windows[position];
      const from = relativeEventIndex(window, check.validFrom);
      const until = relativeEventIndex(window, check.validUntil);
      const sampleAt = relativeEventIndex(window, check.sampleAt);
      if (from === index && window.baseline === null) {
        window.baseline = sample.values[check.signal] ?? 'x';
      }
      if (
        check.stability === 'window' &&
        window.baseline !== null &&
        from !== null &&
        index > from &&
        (until === null || index <= until) &&
        (sample.values[check.signal] ?? 'x') !== window.baseline
      ) {
        window.changed = true;
      }
      if (sampleAt === index && window.sampledValue === null) {
        window.sampledValue = sample.values[check.signal] ?? 'x';
        if (
          check.qualifier &&
          (check.qualifierScope ?? 'sample') === 'sample' &&
          !sample.active[check.qualifier]
        ) {
          window.qualifierInactive = true;
        }
      }
      if (
        check.qualifier &&
        check.qualifierScope === 'window' &&
        from !== null &&
        index >= from &&
        (until === null || index <= until) &&
        !sample.active[check.qualifier]
      ) {
        window.qualifierInactive = true;
      }
      if (
        from !== null &&
        until !== null &&
        sampleAt !== null &&
        index >= until &&
        index >= sampleAt &&
        window.baseline !== null &&
        window.sampledValue !== null
      ) {
        const unknown = /[xz]/i.test(window.sampledValue);
        const invalidOrder = until < from || sampleAt < from || sampleAt > until;
        const failed =
          invalidOrder ||
          (check.allowUnknown !== true && unknown) ||
          window.changed ||
          window.qualifierInactive;
        const payload = unknown
          ? { [check.signal]: window.sampledValue.toUpperCase() }
          : {
              [check.signal]: formatCapturedValue(
                window.sampledValue,
                check.format ?? 'hex',
                mapping.signals[check.signal]?.width,
              ),
            };
        findings.push(
          finding(
            rule,
            failed ? 'fail' : 'pass',
            samples[window.start].time,
            sample.time,
            sampleAt - window.start,
            invalidOrder
              ? `${check.signal} sampling point is outside its configured validity window.`
              : unknown && check.allowUnknown !== true
                ? `${check.signal} contains X/Z at its configured sampling point.`
                : window.changed
                  ? `${check.signal} changed inside its configured validity window.`
                  : window.qualifierInactive
                    ? `${check.qualifier} was inactive during the configured ${check.qualifierScope ?? 'sample'} validity check.`
                    : `${check.signal} satisfied its configured sampling and validity relationship.`,
            payload,
          ),
        );
        windows.splice(position, 1);
      }
    }
  }

  if (check.required !== false) {
    for (const window of windows) {
      findings.push(
        finding(
          rule,
          'fail',
          samples[window.start].time,
          samples.at(-1)?.time ?? null,
          null,
          `${check.signal} could not be sampled because its configured event window was not completed.`,
        ),
      );
    }
  }
  return findings;
}

function relativeEventKey(signal: string, edge: 'rise' | 'fall'): string {
  return `${signal}:${edge}`;
}

function relativeEventIndex(window: PayloadRelationWindow, event: ProtocolRelativeEventSpec): number | null {
  const anchor = window.anchors.get(relativeEventKey(event.signal, event.edge));
  return anchor === undefined ? null : anchor + (event.offsetCycles ?? 0);
}

/**
 * Trigger → response latency, with cancellation, timeout, orphan and
 * out-of-order-ID handling. This is the primitive that produces transactions.
 */
function evaluateResponseWindow(
  mapping: ProtocolMappingFile,
  rule: ProtocolRuleSpec,
  samples: readonly Sample[],
): ProtocolAnalysisFinding[] {
  const check = rule.check;
  if (check?.kind !== 'response-window') return [];
  const maximum = check.maximumCyclesParameter
    ? numericParameter(mapping, check.maximumCyclesParameter)
    : (check.maximumCycles ?? 0);
  const minimum = check.minimumCyclesParameter
    ? numericParameter(mapping, check.minimumCyclesParameter)
    : (check.minimumCycles ?? 0);
  const maximumOutstanding = Math.max(
    1,
    check.maximumOutstandingParameter
      ? numericParameter(mapping, check.maximumOutstandingParameter)
      : (check.maximumOutstanding ?? Number.POSITIVE_INFINITY),
  );
  const pending: ResponseWindow[] = [];
  const findings: ProtocolAnalysisFinding[] = [];
  let previousTrigger = false;
  let previousResponse = false;
  let previousCancel = false;
  for (let index = 0; index < samples.length; index += 1) {
    const sample = samples[index];
    if (sample.reset) {
      if (check.resetModeParameter && pending.length) {
        const resetMode = configuredMode(mapping, check.resetModeParameter, 'aborted');
        for (const window of pending) {
          if (resetMode === 'ignore') continue;
          findings.push(
            finding(
              rule,
              resetMode === 'fail' ? 'fail' : 'aborted',
              samples[window.start].time,
              sample.time,
              index - window.start,
              `Reset ${resetMode === 'fail' ? 'interrupted' : 'aborted'} the pending transaction.`,
              capturedPayload(mapping, check.captures, window.triggerValues, {}, false),
            ),
          );
        }
      }
      pending.length = 0;
      previousTrigger = previousResponse = previousCancel = false;
      continue;
    }
    const trigger = Boolean(sample.active[check.trigger]);
    const response = Boolean(sample.active[check.response]);
    const cancel = check.cancel ? Boolean(sample.active[check.cancel]) : false;
    const triggerEdge = trigger && !previousTrigger;
    const responseEdge = response && !previousResponse;
    const cancelEdge = Boolean(check.cancel) && !cancel && previousCancel;
    if (triggerEdge) {
      const triggerValues = Object.fromEntries(
        (check.captures ?? [])
          .filter((capture) => capture.at === 'trigger')
          .map((capture) => [capture.signal, sample.values[capture.signal] ?? 'x']),
      );
      if (pending.length >= maximumOutstanding) {
        findings.push(
          finding(
            rule,
            'fail',
            sample.time,
            null,
            null,
            `${check.trigger} exceeded the maximum ${maximumOutstanding} outstanding ` +
              `transaction${maximumOutstanding === 1 ? '' : 's'}.`,
            capturedPayload(mapping, check.captures, triggerValues, {}, false),
          ),
        );
      } else {
        pending.push({
          start: index,
          triggerValues,
          triggerIdValue: check.triggerId ? (sample.values[check.triggerId] ?? 'x') : undefined,
        });
      }
    }

    if (responseEdge) {
      const responseIdValue = check.responseId ? (sample.values[check.responseId] ?? 'x') : undefined;
      const pendingPosition = pending.findIndex(
        (window) =>
          index - window.start >= minimum &&
          (responseIdValue === undefined ||
            (!/[xz]/i.test(responseIdValue) && window.triggerIdValue === responseIdValue)),
      );
      if (pendingPosition >= 0) {
        const [window] = pending.splice(pendingPosition, 1);
        const latency = index - window.start;
        findings.push(
          finding(
            rule,
            latency <= maximum ? 'pass' : 'fail',
            samples[window.start].time,
            sample.time,
            latency,
            latency <= maximum
              ? `${check.response} arrived ${latency} cycle${latency === 1 ? '' : 's'} after ${check.trigger}.`
              : `${check.response} arrived after ${latency} cycles; maximum is ${maximum}.`,
            capturedPayload(mapping, check.captures, window.triggerValues, sample.values),
          ),
        );
      } else if (
        check.reportOrphanResponse &&
        (!check.orphanModeParameter ||
          configuredMode(mapping, check.orphanModeParameter, 'fail') !== 'ignore')
      ) {
        findings.push(
          finding(
            rule,
            'fail',
            sample.time,
            null,
            null,
            `${check.response} asserted without an eligible ${check.trigger}.`,
          ),
        );
      }
    }

    if (cancelEdge && pending.length) {
      const cancelMode = check.cancelModeParameter
        ? configuredMode(mapping, check.cancelModeParameter, 'aborted')
        : 'aborted';
      const cancelIdValue = check.triggerId ? (sample.values[check.triggerId] ?? 'x') : undefined;
      const cancelPosition = pending.findIndex(
        (window) =>
          cancelIdValue === undefined ||
          (!/[xz]/i.test(cancelIdValue) && window.triggerIdValue === cancelIdValue),
      );
      const cancelled = cancelPosition >= 0 ? pending.splice(cancelPosition, 1) : [];
      for (const window of cancelled) {
        if (cancelMode === 'ignore') continue;
        findings.push(
          finding(
            rule,
            terminalStatus(cancelMode),
            samples[window.start].time,
            sample.time,
            index - window.start,
            cancelMode === 'complete'
              ? `${check.trigger} ended without ${check.response}; transaction completed by policy.`
              : `${check.trigger} was withdrawn before ${check.response}; transaction ${cancelMode === 'fail' ? 'failed' : 'aborted'}.`,
            capturedPayload(mapping, check.captures, window.triggerValues, sample.values, false),
          ),
        );
      }
    }
    while (pending.length && index - pending[0].start > maximum) {
      const window = pending.shift();
      if (!window) break;
      const timeoutMode = check.timeoutModeParameter
        ? configuredMode(mapping, check.timeoutModeParameter, 'fail')
        : 'fail';
      if (timeoutMode === 'ignore') continue;
      findings.push(
        finding(
          rule,
          terminalStatus(timeoutMode),
          samples[window.start].time,
          sample.time,
          null,
          timeoutMode === 'complete'
            ? `${check.response} was optional and did not arrive within ${maximum} cycles.`
            : `${check.response} did not arrive within ${maximum} cycles; transaction ${timeoutMode === 'aborted' ? 'aborted' : 'failed'}.`,
          capturedPayload(mapping, check.captures, window.triggerValues, sample.values, false),
        ),
      );
    }
    previousTrigger = trigger;
    previousResponse = response;
    previousCancel = cancel;
  }
  for (const window of pending) {
    const timeoutMode = check.timeoutModeParameter
      ? configuredMode(mapping, check.timeoutModeParameter, 'fail')
      : 'fail';
    if (timeoutMode === 'ignore') continue;
    findings.push(
      finding(
        rule,
        terminalStatus(timeoutMode),
        samples[window.start].time,
        samples.at(-1)?.time ?? null,
        null,
        timeoutMode === 'complete'
          ? `${check.response} was optional and was not observed before the capture ended.`
          : `${check.response} was not observed before the capture ended; transaction ${timeoutMode === 'aborted' ? 'aborted' : 'failed'}.`,
        capturedPayload(mapping, check.captures, window.triggerValues, samples.at(-1)?.values ?? {}, false),
      ),
    );
  }
  return findings;
}

function terminalStatus(mode: string): ProtocolAnalysisFinding['status'] {
  return mode === 'complete' ? 'pass' : mode === 'aborted' ? 'aborted' : 'fail';
}

function evaluateStableWindow(rule: ProtocolRuleSpec, samples: readonly Sample[]): ProtocolAnalysisFinding[] {
  const check = rule.check;
  if (check?.kind !== 'stable-window') return [];
  const windows: StableWindow[] = [];
  const findings: ProtocolAnalysisFinding[] = [];
  let previousTrigger = false;
  let previousResponse = false;
  let previousCancel = false;
  for (let index = 0; index < samples.length; index += 1) {
    const sample = samples[index];
    if (sample.reset) {
      windows.length = 0;
      previousTrigger = previousResponse = previousCancel = false;
      continue;
    }
    const trigger = Boolean(sample.active[check.trigger]);
    const response = Boolean(sample.active[check.response]);
    const cancel = check.cancel ? Boolean(sample.active[check.cancel]) : false;
    const triggerEdge = trigger && !previousTrigger;
    const responseEdge = response && !previousResponse;
    const cancelEdge = Boolean(check.cancel) && !cancel && previousCancel;

    if (responseEdge && windows.length) {
      const window = windows.shift();
      if (window) {
        trackChanges(window, check.signals, sample.values);
        findings.push(
          finding(
            rule,
            window.changed.size ? 'fail' : 'pass',
            samples[window.start].time,
            sample.time,
            index - window.start,
            window.changed.size
              ? `${[...window.changed].join(', ')} changed before ${check.response}.`
              : `${check.signals.join(', ')} remained stable until ${check.response}.`,
          ),
        );
      }
    } else if (cancelEdge && windows.length) {
      windows.length = 0;
    } else {
      for (const window of windows) trackChanges(window, check.signals, sample.values);
    }

    if (triggerEdge) {
      windows.push({
        start: index,
        values: Object.fromEntries(check.signals.map((key) => [key, sample.values[key] ?? 'x'])),
        changed: new Set(),
      });
    }
    previousTrigger = trigger;
    previousResponse = response;
    previousCancel = cancel;
  }
  return findings;
}

function trackChanges(
  window: StableWindow,
  signals: readonly string[],
  values: Readonly<Record<string, string>>,
): void {
  for (const key of signals) {
    if ((values[key] ?? 'x') !== window.values[key]) window.changed.add(key);
  }
}

function evaluateValueOperation(
  mapping: ProtocolMappingFile,
  rule: ProtocolRuleSpec,
  samples: readonly Sample[],
): ProtocolAnalysisFinding[] {
  const check = rule.check;
  if (check?.kind !== 'value-operation') return [];
  const pending: ValueWindow[] = [];
  const findings: ProtocolAnalysisFinding[] = [];
  let previousTrigger = false;
  let previousResponse = false;
  for (let index = 0; index < samples.length; index += 1) {
    const sample = samples[index];
    if (sample.reset) {
      pending.length = 0;
      previousTrigger = previousResponse = false;
      continue;
    }
    const trigger = Boolean(sample.active[check.trigger]);
    const response = Boolean(sample.active[check.response]);
    if (trigger && !previousTrigger) {
      pending.push({
        start: index,
        inputs: check.inputs.map((key) => sample.values[key] ?? 'x'),
      });
    }
    if (response && !previousResponse) {
      const captured = pending.shift();
      if (!captured) {
        if (check.reportOrphanResponse) {
          findings.push(
            finding(
              rule,
              'fail',
              sample.time,
              null,
              null,
              `${check.response} asserted without ${check.trigger}.`,
            ),
          );
        }
      } else {
        const actualText = sample.values[check.output] ?? 'x';
        const evaluated = evaluateOperation(
          check.operation,
          captured.inputs,
          actualText,
          mapping.signals[check.output]?.width ?? actualText.length,
        );
        findings.push(
          finding(
            rule,
            evaluated.pass ? 'pass' : 'fail',
            samples[captured.start].time,
            sample.time,
            index - captured.start,
            evaluated.message,
          ),
        );
      }
    }
    previousTrigger = trigger;
    previousResponse = response;
  }
  return findings;
}

function evaluateOperation(
  operation: 'add' | 'subtract' | 'equal',
  inputTexts: readonly string[],
  actualText: string,
  outputWidth: number,
): { pass: boolean; message: string } {
  const inputs = inputTexts.map(binaryValue);
  const actual = binaryValue(actualText);
  if (inputs.some((value) => value === null) || actual === null) {
    return {
      pass: false,
      message: 'Data relationship is inconclusive because an input or output contains X/Z.',
    };
  }
  const knownInputs = inputs as bigint[];
  let expected = knownInputs[0];
  if (operation === 'add') expected = knownInputs.reduce((total, value) => total + value, 0n);
  if (operation === 'subtract') {
    expected = knownInputs.slice(1).reduce((total, value) => total - value, expected);
  }
  const width = Math.max(1, outputWidth);
  const modulus = 1n << BigInt(width);
  expected = ((expected % modulus) + modulus) % modulus;
  const pass = expected === actual;
  return {
    pass,
    message: pass
      ? `Data relationship passed: output = ${formatValue(actual)}.`
      : `Data relationship failed: expected ${formatValue(expected)}, observed ${formatValue(actual)}.`,
  };
}

function evaluateActiveWidth(
  mapping: ProtocolMappingFile,
  rule: ProtocolRuleSpec,
  samples: readonly Sample[],
): ProtocolAnalysisFinding[] {
  const check = rule.check;
  if (check?.kind !== 'minimum-active') return [];
  const minimum = numericParameter(mapping, check.cyclesParameter);
  const maximum = check.maximumCyclesParameter
    ? numericParameter(mapping, check.maximumCyclesParameter)
    : Number.POSITIVE_INFINITY;
  const findings: ProtocolAnalysisFinding[] = [];
  let start = -1;
  for (let index = 0; index <= samples.length; index += 1) {
    if (index < samples.length && samples[index].reset) {
      start = -1;
      continue;
    }
    const active = index < samples.length && Boolean(samples[index].active[check.signal]);
    if (active && start < 0) start = index;
    if (!active && start >= 0) {
      const cycles = index - start;
      const end = samples[Math.min(index, samples.length - 1)]?.time ?? samples[start].time;
      const pass = cycles >= minimum && cycles <= maximum;
      findings.push(
        finding(
          rule,
          pass ? 'pass' : 'fail',
          samples[start].time,
          end,
          cycles,
          pass
            ? `${check.signal} stayed active for ${cycles} cycle${cycles === 1 ? '' : 's'}.`
            : `${check.signal} pulse was ${cycles} cycles; expected ${minimum}${Number.isFinite(maximum) ? `–${maximum}` : '+'}.`,
        ),
      );
      start = -1;
    }
  }
  return findings;
}

function finding(
  rule: ProtocolRuleSpec,
  status: ProtocolAnalysisFinding['status'],
  start: bigint,
  end: bigint | null,
  latency: number | null,
  message: string,
  payload?: Readonly<Record<string, string>>,
): ProtocolAnalysisFinding {
  return {
    ruleId: rule.id,
    severity: rule.severity,
    status,
    startTime: start.toString(),
    endTime: end?.toString() ?? null,
    latencyCycles: latency,
    message,
    ...(payload && Object.keys(payload).length ? { payload: { ...payload } } : {}),
  };
}

function capturedPayload(
  mapping: ProtocolMappingFile,
  captures: readonly ProtocolPayloadCaptureSpec[] | undefined,
  triggerValues: Readonly<Record<string, string>>,
  responseValues: Readonly<Record<string, string>>,
  includeResponse = true,
): Record<string, string> | undefined {
  if (!captures?.length) return undefined;
  return Object.fromEntries(
    captures
      .filter((capture) => capture.at === 'trigger' || includeResponse)
      .map((capture) => {
        const value =
          capture.at === 'trigger'
            ? (triggerValues[capture.signal] ?? 'x')
            : (responseValues[capture.signal] ?? 'x');
        return [
          capture.signal,
          formatCapturedValue(value, capture.format ?? 'hex', mapping.signals[capture.signal]?.width),
        ];
      }),
  );
}

/** Formats a sampled bit string; unknown values are shown verbatim, uppercased. */
export function formatCapturedValue(
  value: string,
  format: ProtocolDisplayFormat,
  configuredWidth?: number,
): string {
  const known = binaryValue(value);
  if (known === null) return value.toUpperCase();
  if (format === 'binary') return `0b${value}`;
  if (format === 'decimal') return known.toString(10);
  if (format === 'signed') {
    const width = BigInt(Math.max(1, configuredWidth ?? value.length));
    const sign = 1n << (width - 1n);
    const signed = known & sign ? known - (1n << width) : known;
    return signed.toString(10);
  }
  return `0x${known.toString(16).toUpperCase()}`;
}

function ruleEnabled(mapping: ProtocolMappingFile, condition: ProtocolRuleCondition | undefined): boolean {
  if (!condition) return true;
  return (
    (mapping.parameters[condition.parameter] ?? mapping.timing[condition.parameter]) === condition.equals
  );
}

function configuredMode(mapping: ProtocolMappingFile, key: string, fallback: string): string {
  return String(mapping.parameters[key] ?? mapping.timing[key] ?? fallback);
}

function numericParameter(mapping: ProtocolMappingFile, key: string): number {
  const value = mapping.parameters[key] ?? mapping.timing[key] ?? 0;
  const numeric = Number(value);
  return Number.isFinite(numeric) ? numeric : 0;
}

function binaryValue(value: string): bigint | null {
  const normalized = value.trim().toLowerCase();
  return /^[01]+$/.test(normalized) ? BigInt(`0b${normalized}`) : null;
}

/** Pads or truncates a raw VCD value to the mapped width, extending X/Z. */
function normalizeValue(value: string, width: number): string {
  const normalized = value.trim().toLowerCase();
  if ((normalized === 'x' || normalized === 'z') && width > 1) return normalized.repeat(width);
  const padding = normalized.startsWith('x') || normalized.startsWith('z') ? normalized[0] : '0';
  return normalized.padStart(width, padding).slice(-width);
}

function normalizedBit(value: string): string {
  return value.trim().toLowerCase().slice(-1);
}

function formatValue(value: bigint): string {
  return `0x${value.toString(16).toUpperCase()} (${value})`;
}
