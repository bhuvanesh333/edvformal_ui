import type {
  ClockDefinition,
  ComboLoop,
  ComplexityBuckets,
  ConnectivityCheck,
  ConnectivityRules,
  CoverageReport,
  EquivalenceCounterexample,
  EquivalencePoint,
  LoopHeatmapEntry,
  ProfilerEntry,
  StimulusCoverage,
  TestbenchIssue,
} from '../domain/models';
import type { Result } from '../result/Result';

/** Port: the analysis applications (Coverage, Profiler, FCV, FTA, FEC, clocks, loops). */
export interface AnalysisRepository {
  getCoverageReport(): Promise<Result<CoverageReport>>;

  getProfilerEntries(): Promise<Result<readonly ProfilerEntry[]>>;
  getComplexityBuckets(): Promise<Result<ComplexityBuckets>>;

  getConnectivityChecks(): Promise<Result<readonly ConnectivityCheck[]>>;
  getConnectivityRules(): Promise<Result<ConnectivityRules>>;

  getStimulusCoverage(): Promise<Result<readonly StimulusCoverage[]>>;
  getTestbenchIssues(): Promise<Result<readonly TestbenchIssue[]>>;

  getEquivalencePoints(): Promise<Result<readonly EquivalencePoint[]>>;
  getEquivalenceCounterexample(): Promise<Result<EquivalenceCounterexample>>;

  getClocks(): Promise<Result<readonly ClockDefinition[]>>;
  getComboLoops(): Promise<Result<readonly ComboLoop[]>>;
  getLoopHeatmap(): Promise<Result<readonly LoopHeatmapEntry[]>>;
}
