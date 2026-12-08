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
} from '@core/domain/models';
import type { AnalysisRepository } from '@core/ports';
import { ok, type Result } from '@core/result/Result';
import { simulate } from './latency';
import {
  SEED_CLOCKS,
  SEED_COMBO_LOOPS,
  SEED_COMPLEXITY,
  SEED_CONNECTIVITY,
  SEED_CONNECTIVITY_RULES,
  SEED_COVERAGE,
  SEED_EQUIVALENCE,
  SEED_EQUIVALENCE_CEX,
  SEED_LOOP_HEATMAP,
  SEED_PROFILER,
  SEED_STIMULUS,
  SEED_TESTBENCH_ISSUES,
} from './seed';

export class MockAnalysisRepository implements AnalysisRepository {
  async getCoverageReport(): Promise<Result<CoverageReport>> {
    return simulate(ok(SEED_COVERAGE));
  }

  async getProfilerEntries(): Promise<Result<readonly ProfilerEntry[]>> {
    return simulate(ok(SEED_PROFILER));
  }

  async getComplexityBuckets(): Promise<Result<ComplexityBuckets>> {
    return simulate(ok(SEED_COMPLEXITY));
  }

  async getConnectivityChecks(): Promise<Result<readonly ConnectivityCheck[]>> {
    return simulate(ok(SEED_CONNECTIVITY));
  }

  async getConnectivityRules(): Promise<Result<ConnectivityRules>> {
    return simulate(ok(SEED_CONNECTIVITY_RULES));
  }

  async getStimulusCoverage(): Promise<Result<readonly StimulusCoverage[]>> {
    return simulate(ok(SEED_STIMULUS));
  }

  async getTestbenchIssues(): Promise<Result<readonly TestbenchIssue[]>> {
    return simulate(ok(SEED_TESTBENCH_ISSUES));
  }

  async getEquivalencePoints(): Promise<Result<readonly EquivalencePoint[]>> {
    return simulate(ok(SEED_EQUIVALENCE));
  }

  async getEquivalenceCounterexample(): Promise<Result<EquivalenceCounterexample>> {
    return simulate(ok(SEED_EQUIVALENCE_CEX));
  }

  async getClocks(): Promise<Result<readonly ClockDefinition[]>> {
    return simulate(ok(SEED_CLOCKS));
  }

  async getComboLoops(): Promise<Result<readonly ComboLoop[]>> {
    return simulate(ok(SEED_COMBO_LOOPS));
  }

  async getLoopHeatmap(): Promise<Result<readonly LoopHeatmapEntry[]>> {
    return simulate(ok(SEED_LOOP_HEATMAP));
  }
}
