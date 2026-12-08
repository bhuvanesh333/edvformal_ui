/**
 * Protocol schema, signal-mapping and analysis types.
 *
 * Nothing here is specific to any one protocol. A protocol is described
 * entirely by data — its logical signals, its parameters, its timing and its
 * rules — so the mapping UI can build itself from a schema it has never seen
 * before, and a new protocol is a file rather than a code change.
 *
 * Unlike the rest of `core/domain/models`, these types use mutable arrays. They
 * describe a JSON *document* that is parsed, edited, stored in Redux and
 * re-serialised, so they must stay structurally assignable in both directions;
 * `readonly` arrays here would force a draft-view type for every nested list
 * (signals, rules, captures, related widths) with no invariant gained.
 */

export type ProtocolSignalRole =
  | 'clock'
  | 'reset'
  | 'request'
  | 'grant'
  | 'valid'
  | 'ready'
  | 'enable'
  | 'ack'
  | 'busy'
  | 'payload'
  | 'address'
  | 'command'
  | 'opcode'
  | 'id'
  | 'tag'
  | 'length'
  | 'priority'
  | 'error'
  | 'response'
  | 'status'
  | 'control'
  | 'data'
  | 'custom';

export type ProtocolSignalType = 'scalar' | 'vector';
export type ActiveLevel = 'high' | 'low';
export type ProtocolDisplayFormat = 'hex' | 'decimal' | 'binary' | 'signed';

export interface ProtocolPayloadCaptureSpec {
  signal: string;
  at: 'trigger' | 'response';
  format?: ProtocolDisplayFormat;
}

export type ProtocolEventEdge = 'rise' | 'fall';

/** A clock-sampled signal edge plus a non-negative cycle offset. */
export interface ProtocolRelativeEventSpec {
  signal: string;
  edge: ProtocolEventEdge;
  offsetCycles?: number;
}

/** A width the user may set, rather than one the protocol fixes. */
export interface ProtocolWidthRange {
  min: number;
  max: number;
  default: number;
}

export interface ProtocolSignalSpec {
  /** Stable identifier used by rules and by the saved mapping. */
  key: string;
  label: string;
  role: ProtocolSignalRole;
  required: boolean;
  type: ProtocolSignalType;
  /** A fixed bit width, or a range the user picks from. */
  width: number | ProtocolWidthRange;
  /** Polarity the protocol expects; the user may override per mapping. */
  activeLevel?: ActiveLevel;
  /** False pins the polarity so the mapping page renders it read-only. */
  polarityConfigurable?: boolean;
  description?: string;
}

export type ProtocolParameterType = 'integer' | 'number' | 'boolean' | 'enum' | 'time';

/**
 * One configurable value. Used for both `parameters` and `timing`; the two are
 * separate arrays only so the page can group them under their own headings.
 */
export interface ProtocolParameterSpec {
  key: string;
  label: string;
  type: ProtocolParameterType;
  required?: boolean;
  default?: number | boolean | string;
  min?: number;
  max?: number;
  /** Free text shown after the field: "cycles", "ns", "MHz". */
  unit?: string;
  /** Allowed values when `type` is "enum". */
  options?: string[];
  description?: string;
}

export type ProtocolRuleSeverity = 'error' | 'warning' | 'info';

export type ProtocolParameterValue = number | boolean | string;

export interface ProtocolRuleCondition {
  parameter: string;
  equals: ProtocolParameterValue;
}

export type ProtocolRuleCheck =
  | {
      kind: 'requires-active';
      signal: string;
      requires: string;
    }
  | {
      kind: 'response-window';
      trigger: string;
      response: string;
      maximumCyclesParameter?: string;
      maximumCycles?: number;
      minimumCyclesParameter?: string;
      minimumCycles?: number;
      cancel?: string;
      cancelModeParameter?: string;
      /** Classification when no response arrives before the maximum latency. */
      timeoutModeParameter?: string;
      resetModeParameter?: string;
      reportOrphanResponse?: boolean;
      orphanModeParameter?: string;
      maximumOutstandingParameter?: string;
      maximumOutstanding?: number;
      /** Optional request/response identifiers for out-of-order correlation. */
      triggerId?: string;
      responseId?: string;
      /** Promote this response window into the transaction view. */
      recordTransaction?: boolean;
      /** Values copied into the resulting transaction finding. */
      captures?: ProtocolPayloadCaptureSpec[];
    }
  | {
      kind: 'minimum-active';
      signal: string;
      cyclesParameter: string;
      maximumCyclesParameter?: string;
    }
  | {
      kind: 'stable-window';
      trigger: string;
      response: string;
      signals: string[];
      cancel?: string;
    }
  | {
      kind: 'value-operation';
      trigger: string;
      response: string;
      inputs: string[];
      output: string;
      operation: 'add' | 'subtract' | 'equal';
      reportOrphanResponse?: boolean;
    }
  | {
      kind: 'width-relation';
      base: string;
      related: { signal: string; offset: number }[];
    }
  | {
      kind: 'known-values';
      signals: string[];
      /** Check only while this qualifier is active; omit for every sampled edge. */
      when?: string;
    }
  | {
      /** Checks one payload's sampling point and optional validity/stability window. */
      kind: 'payload-window';
      trigger: string;
      signal: string;
      validFrom: ProtocolRelativeEventSpec;
      validUntil: ProtocolRelativeEventSpec;
      sampleAt: ProtocolRelativeEventSpec;
      required?: boolean;
      allowUnknown?: boolean;
      stability?: 'sample' | 'window';
      format?: ProtocolDisplayFormat;
      maximumOutstandingParameter?: string;
      maximumOutstanding?: number;
      /** Optional validity qualifier checked at the sample or across the window. */
      qualifier?: string;
      qualifierScope?: 'sample' | 'window';
      /** Optional IDs used when completion events can arrive out of order. */
      triggerId?: string;
      responseId?: string;
    };

export type ProtocolRuleCheckKind = ProtocolRuleCheck['kind'];

/**
 * A behavioural rule. `expression` is optional display text; `check` is the
 * protocol-neutral executable form consumed by the analyzer.
 */
export interface ProtocolRuleSpec {
  id: string;
  description: string;
  severity: ProtocolRuleSeverity;
  expression?: string;
  /** Signal keys the rule reads, for display and for dependency checking. */
  appliesTo?: string[];
  /** Machine-readable rule interpreted by the generic protocol analyzer. */
  check?: ProtocolRuleCheck;
  /** Optional parameter gate for enabling/disabling a rule without editing JSON. */
  enabledWhen?: ProtocolRuleCondition;
}

export interface ProtocolSchema {
  kind: 'edva-protocol-schema';
  schemaVersion: 1;
  name: string;
  version: string;
  description?: string;
  signals: ProtocolSignalSpec[];
  parameters?: ProtocolParameterSpec[];
  timing?: ProtocolParameterSpec[];
  rules?: ProtocolRuleSpec[];
}

/** Name + version, the pair that identifies a schema in the library. */
export interface ProtocolSchemaIdentity {
  name: string;
  version: string;
}

/** An in-place schema edit: which identity was replaced, and by what. */
export interface ProtocolSchemaUpdate {
  previous: ProtocolSchemaIdentity;
  schema: ProtocolSchema;
}

/** One logical signal bound to a signal in the loaded VCD. */
export interface ProtocolSignalBinding {
  /** VCD signal id, or null while the slot is still unmapped. */
  signalId: number | null;
  /** Qualified path, kept so a saved mapping is readable and re-resolvable. */
  path: string;
  activeLevel: ActiveLevel;
  /** Chosen width for a signal whose schema width is a range. */
  width?: number;
}

/**
 * What Save produces: the template, its configured values and the VCD bindings,
 * together in one self-contained file. The schema is embedded rather than
 * referenced so a mapping stays readable after its source file moves away.
 */
export interface ProtocolMappingFile {
  kind: 'edva-protocol-mapping';
  version: 1;
  savedAt: string;
  /** Workspace-relative key of the VCD this mapping was built against. */
  sourceKey: string;
  protocol: ProtocolSchema;
  parameters: Record<string, ProtocolParameterValue>;
  timing: Record<string, ProtocolParameterValue>;
  signals: Record<string, ProtocolSignalBinding>;
}

export type ProtocolIssueSeverity = 'error' | 'warning';

export interface ProtocolIssue {
  severity: ProtocolIssueSeverity;
  scope: 'schema' | 'signal' | 'parameter' | 'timing';
  /** Signal or parameter key the issue belongs to, when it has one. */
  key?: string;
  message: string;
}

export interface ProtocolAnalysisFinding {
  ruleId: string;
  severity: ProtocolRuleSeverity;
  status: 'pass' | 'fail' | 'aborted';
  startTime: string;
  endTime: string | null;
  latencyCycles: number | null;
  message: string;
  /** Formatted payload sampled at the configured transaction boundary. */
  payload?: Record<string, string>;
}

export interface ProtocolTransactionViolation {
  ruleId: string;
  severity: ProtocolRuleSeverity;
  time: string;
  message: string;
}

export interface ProtocolTransactionRecord {
  transactionId: number;
  startTime: string;
  endTime: string | null;
  latencyCycles: number | null;
  status: 'completed' | 'failed' | 'aborted' | 'timeout';
  payload: Record<string, string>;
  violations: ProtocolTransactionViolation[];
}

export interface ProtocolAnalysisResult {
  protocolName: string;
  clockEdges: number;
  transactions: ProtocolTransactionRecord[];
  findings: ProtocolAnalysisFinding[];
  passed: number;
  failed: number;
  aborted: number;
}

export type ProtocolSchemaParseResult =
  | { ok: true; schema: ProtocolSchema; warnings: string[] }
  | { ok: false; errors: string[] };

/** Every parameter's default, for seeding a freshly selected protocol. */
export function defaultParameterValues(
  specs: readonly ProtocolParameterSpec[] | undefined,
): Record<string, ProtocolParameterValue> {
  const values: Record<string, ProtocolParameterValue> = {};
  for (const spec of specs ?? []) {
    if (spec.default !== undefined) {
      values[spec.key] = spec.default;
      continue;
    }
    if (spec.type === 'boolean') values[spec.key] = false;
    else if (spec.type === 'enum') values[spec.key] = spec.options?.[0] ?? '';
    else values[spec.key] = spec.min ?? 0;
  }
  return values;
}

/** Empty bindings carrying each signal's default polarity and width. */
export function defaultSignalBindings(
  signals: readonly ProtocolSignalSpec[],
): Record<string, ProtocolSignalBinding> {
  const bindings: Record<string, ProtocolSignalBinding> = {};
  for (const signal of signals) {
    bindings[signal.key] = {
      signalId: null,
      path: '',
      activeLevel: signal.activeLevel ?? 'high',
      width: typeof signal.width === 'number' ? signal.width : signal.width.default,
    };
  }
  return bindings;
}

export function widthLabel(width: number | ProtocolWidthRange): string {
  return typeof width === 'number' ? `${width}` : `${width.min}–${width.max}`;
}

export function sameSchemaIdentity(
  schema: ProtocolSchemaIdentity,
  identity: ProtocolSchemaIdentity,
): boolean {
  return schema.name === identity.name && schema.version === identity.version;
}

/** Filesystem/URL-safe form of a protocol or schema name. */
export function protocolSlug(value: string): string {
  return (
    value
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '') || 'protocol'
  );
}
