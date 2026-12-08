import type { ProofStatus } from '../enums';

/** Coverage & sign-off dashboard payload. */
export interface CoverageReport {
  readonly proven: CoverageBucket;
  readonly falsified: CoverageBucket;
  readonly bounded: CoverageBucket;
  readonly undetermined: CoverageBucket;
  readonly modules: readonly ModuleCoverage[];
  readonly vacuityWarnings: readonly VacuityWarning[];
  readonly regressionDiff: readonly RegressionEntry[];
  readonly lastRunSeconds: number;
}

export interface CoverageBucket {
  readonly count: number;
  readonly percent: number;
}

export interface ModuleCoverage {
  readonly module: string;
  /** Cone-of-influence coverage, percent. */
  readonly coiPercent: number;
  readonly reachabilityPercent: number;
}

export interface VacuityWarning {
  readonly property: string;
  readonly reason: string;
}

export interface RegressionEntry {
  readonly direction: 'improved' | 'regressed' | 'slower';
  readonly property: string;
  readonly detail: string;
}

/** Formal profiler / complexity manager row. */
export interface ProfilerEntry {
  readonly property: string;
  readonly seconds: number;
  readonly propertyType: 'safety' | 'liveness';
  readonly engineDepth: number;
  readonly complexity: 'Low' | 'Med' | 'High';
}

export interface ComplexityBuckets {
  readonly high: number;
  readonly medium: number;
  readonly low: number;
}

/** Formal Connectivity Verification (FCV) row. */
export interface ConnectivityCheck {
  readonly id: string;
  readonly signal: string;
  readonly signalType: 'clock' | 'reset' | 'handshake' | 'control' | 'interrupt';
  readonly driver: string;
  readonly loads: number;
  readonly status: ProofStatus;
  readonly note: string;
}

export interface ConnectivityRules {
  readonly clockCheck: boolean;
  readonly resetCheck: boolean;
  readonly handshakeCheck: boolean;
  readonly undrivenCheck: boolean;
  readonly fanoutLimit: number;
  readonly checkDepth: number;
}

/** Formal Testbench Analyzer (FTA) stimulus row. */
export interface StimulusCoverage {
  readonly id: string;
  readonly signal: string;
  readonly signalKind: 'clock' | 'reset' | 'input' | 'bus';
  readonly coveragePercent: number;
  readonly isAdequate: boolean;
  readonly note: string;
}

export interface TestbenchIssue {
  readonly level: 'warn' | 'info';
  readonly message: string;
}

/** Formal Equivalence Check (FEC) row. */
export interface EquivalencePoint {
  readonly id: string;
  readonly output: string;
  readonly referenceSignal: string;
  readonly implementationSignal: string;
  readonly operationsCovered: string;
  readonly status: ProofStatus;
  readonly depth: number;
}

export interface EquivalenceCounterexample {
  readonly output: string;
  readonly cycle: number;
  readonly stimulus: string;
  readonly referenceValue: string;
  readonly implementationValue: string;
  readonly rootCause: string;
}

/** Clock viewer row. */
export interface ClockDefinition {
  readonly id: string;
  readonly name: string;
  readonly clockType: 'primary' | 'derived' | 'async';
  readonly factor: number | null;
  readonly isDefined: boolean;
  readonly derivedFrom: string | null;
  readonly issue: string | null;
}

/** Combinational loop viewer row. */
export interface ComboLoop {
  readonly id: string;
  readonly length: number;
  readonly path: readonly string[];
  readonly isCut: boolean;
}

export interface LoopHeatmapEntry {
  readonly signal: string;
  /** Involvement in enumerated loops, 0..1. */
  readonly intensity: number;
}

/** Environment setup flow step. */
export interface SetupStep {
  readonly index: number;
  readonly title: string;
  readonly command: string;
  readonly state: 'done' | 'active' | 'pending';
}

export interface EngineSettings {
  readonly engineMode: string;
  readonly orchestration: string;
  readonly proofTimeLimitSeconds: number;
  readonly perPropertyLimitSeconds: number;
  readonly maxJobs: number;
  readonly maxLicenses: number;
  readonly satSolver: string;
  readonly smtSolver: string;
}
