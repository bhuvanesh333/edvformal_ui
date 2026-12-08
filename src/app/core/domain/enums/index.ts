/** Proof outcome of a single property. Mirrors the shape-coded chips in the design. */
export const ProofStatus = {
  Proven: 'proven',
  Falsified: 'falsified',
  Bounded: 'bounded',
  Undetermined: 'undet',
  Running: 'running',
  Error: 'error',
} as const;
export type ProofStatus = (typeof ProofStatus)[keyof typeof ProofStatus];

export const PROOF_STATUS_ORDER: readonly ProofStatus[] = [
  ProofStatus.Proven,
  ProofStatus.Falsified,
  ProofStatus.Bounded,
  ProofStatus.Undetermined,
  ProofStatus.Running,
  ProofStatus.Error,
];

/** A status is conclusive when it needs no further proof effort. */
export const CONCLUSIVE_STATUSES: readonly ProofStatus[] = [ProofStatus.Proven, ProofStatus.Bounded];

export const isConclusive = (status: ProofStatus): boolean => CONCLUSIVE_STATUSES.includes(status);

export const isOpen = (status: ProofStatus): boolean =>
  status === ProofStatus.Bounded || status === ProofStatus.Undetermined || status === ProofStatus.Running;

/** SVA construct kind. */
export const PropertyKind = {
  Assert: 'assert',
  Assume: 'assume',
  Cover: 'cover',
  Liveness: 'liveness',
} as const;
export type PropertyKind = (typeof PropertyKind)[keyof typeof PropertyKind];

/**
 * SymbiYosys verification mode — the literal written to `[options] mode`.
 *
 * These strings are **file syntax, not labels**. `sby` accepts `bmc` and
 * `prove`; anything else is rejected, and an existing `.sby` read back in says
 * `bmc`, so renaming these values breaks both generation and round-tripping.
 * The operator-facing names ("Bounded Proof", "Full Proof") live in
 * `shared/constants/sbyModePresentation.ts` and are pinned by its test.
 */
export const SbyMode = {
  Bmc: 'bmc',
  Prove: 'prove',
} as const;
export type SbyMode = (typeof SbyMode)[keyof typeof SbyMode];

/** SymbiYosys expected outcome — `[options] expect`. */
export const SbyExpect = {
  Any: '',
  Pass: 'pass',
  Fail: 'fail',
  Unknown: 'unknown',
} as const;
export type SbyExpect = (typeof SbyExpect)[keyof typeof SbyExpect];

/** Verification application shown in the app-tab strip. */
export const VerificationApp = {
  FPV: 'FPV',
  FCV: 'FCV',
  // FTA: 'FTA',
  // FEC: 'FEC',
  // Coverage: 'Coverage',
} as const;
export type VerificationApp = (typeof VerificationApp)[keyof typeof VerificationApp];

/** Source file role in the project. */
export const SourceFileKind = {
  Rtl: 'rtl',
  Sva: 'sva',
  Header: 'header',
  Package: 'package',
} as const;
export type SourceFileKind = (typeof SourceFileKind)[keyof typeof SourceFileKind];

/** Editor language ids registered with monaco. */
export const EditorLanguage = {
  SystemVerilog: 'systemverilog',
  Verilog: 'verilog',
  Sby: 'sby',
  Tcl: 'tcl',
  PlainText: 'plaintext',
} as const;
export type EditorLanguage = (typeof EditorLanguage)[keyof typeof EditorLanguage];

/** Console line severity. */
export const LogLevel = {
  Trace: 'trace',
  Debug: 'debug',
  Info: 'info',
  Ok: 'ok',
  Warn: 'warn',
  Error: 'error',
  Command: 'command',
} as const;
export type LogLevel = (typeof LogLevel)[keyof typeof LogLevel];

/** Waveform value radix. */
export const Radix = {
  Hex: 'hex',
  Binary: 'bin',
  Decimal: 'dec',
  Signed: 'signed',
} as const;
export type Radix = (typeof Radix)[keyof typeof Radix];
