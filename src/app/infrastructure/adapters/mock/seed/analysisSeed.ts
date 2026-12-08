import { ProofStatus } from '@core/domain/enums';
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

export const SEED_COVERAGE: CoverageReport = {
  proven: { count: 98, percent: 76 },
  falsified: { count: 6, percent: 5 },
  bounded: { count: 14, percent: 11 },
  undetermined: { count: 10, percent: 8 },
  modules: [
    { module: 'u_fifo', coiPercent: 92, reachabilityPercent: 88 },
    { module: 'u_arb', coiPercent: 74, reachabilityPercent: 70 },
    { module: 'u_csr', coiPercent: 96, reachabilityPercent: 90 },
    { module: 'u_dma', coiPercent: 61, reachabilityPercent: 55 },
  ],
  vacuityWarnings: [
    {
      property: 'u_fifo.depth_cover',
      reason: 'vacuous pass — antecedent never true',
    },
    { property: 'u_arb.legacy_check', reason: 'over-constrained by assume g3' },
  ],
  regressionDiff: [
    {
      direction: 'improved',
      property: 'u_csr.rw_field_persist',
      detail: 'bounded(24) → proven',
    },
    {
      direction: 'regressed',
      property: 'u_fifo.wptr_stable',
      detail: 'proven → falsified(17)',
    },
    {
      direction: 'slower',
      property: 'u_arb.no_starvation',
      detail: '12.4s → 45.0s  (+262%)',
    },
  ],
  lastRunSeconds: 252,
};

export const SEED_PROFILER: readonly ProfilerEntry[] = [
  {
    property: 'u_arb.no_starvation',
    seconds: 45.0,
    propertyType: 'liveness',
    engineDepth: 6,
    complexity: 'High',
  },
  {
    property: 'u_fifo.wptr_stable',
    seconds: 1.1,
    propertyType: 'safety',
    engineDepth: 2,
    complexity: 'Low',
  },
  {
    property: 'u_csr.ro_field_immutable',
    seconds: 3.1,
    propertyType: 'safety',
    engineDepth: 3,
    complexity: 'Med',
  },
  {
    property: 'u_dma.burst_order',
    seconds: 38.5,
    propertyType: 'safety',
    engineDepth: 5,
    complexity: 'High',
  },
];

export const SEED_COMPLEXITY: ComplexityBuckets = {
  high: 2,
  medium: 5,
  low: 121,
};

export const SEED_CONNECTIVITY: readonly ConnectivityCheck[] = [
  {
    id: 'c-clk',
    signal: 'clk',
    signalType: 'clock',
    driver: 'osc_pll.CLKOUT0',
    loads: 8,
    status: ProofStatus.Proven,
    note: 'Primary clock — all flops in domain',
  },
  {
    id: 'c-rst',
    signal: 'rst_n',
    signalType: 'reset',
    driver: 'por_ctrl.rst_n',
    loads: 6,
    status: ProofStatus.Proven,
    note: 'Active-low async reset',
  },
  {
    id: 'c-pready',
    signal: 'pready',
    signalType: 'handshake',
    driver: 'u_csr.pready',
    loads: 2,
    status: ProofStatus.Proven,
    note: 'APB ready signal',
  },
  {
    id: 'c-wren',
    signal: 'wr_en',
    signalType: 'control',
    driver: 'bus_fabric.wr_en',
    loads: 1,
    status: ProofStatus.Proven,
    note: 'FIFO write enable',
  },
  {
    id: 'c-async',
    signal: 'async_clk',
    signalType: 'clock',
    driver: '(?)',
    loads: 0,
    status: ProofStatus.Error,
    note: 'No clock source found',
  },
  {
    id: 'c-intr',
    signal: 'intr_out[3:0]',
    signalType: 'interrupt',
    driver: 'u_csr.intr',
    loads: 3,
    status: ProofStatus.Bounded,
    note: 'Interrupt lines — bounded 24 cycles',
  },
  {
    id: 'c-dma',
    signal: 'dma_req',
    signalType: 'control',
    driver: 'dma_engine.req',
    loads: 2,
    status: ProofStatus.Undetermined,
    note: 'Undetermined — running',
  },
  {
    id: 'c-axi',
    signal: 'axi_wvalid',
    signalType: 'handshake',
    driver: 'u_dma.wvalid',
    loads: 1,
    status: ProofStatus.Proven,
    note: 'AXI4 write valid',
  },
];

export const SEED_CONNECTIVITY_RULES: ConnectivityRules = {
  clockCheck: true,
  resetCheck: true,
  handshakeCheck: true,
  undrivenCheck: true,
  fanoutLimit: 16,
  checkDepth: 24,
};

export const SEED_STIMULUS: readonly StimulusCoverage[] = [
  {
    id: 's-clk',
    signal: 'clk',
    signalKind: 'clock',
    coveragePercent: 100,
    isAdequate: true,
    note: 'Free-running.',
  },
  {
    id: 's-rst',
    signal: 'rst_n',
    signalKind: 'reset',
    coveragePercent: 100,
    isAdequate: true,
    note: 'Both polarities seen.',
  },
  {
    id: 's-wren',
    signal: 'wr_en',
    signalKind: 'input',
    coveragePercent: 83,
    isAdequate: true,
    note: 'Random. High / Low both seen.',
  },
  {
    id: 's-rden',
    signal: 'rd_en',
    signalKind: 'input',
    coveragePercent: 81,
    isAdequate: true,
    note: 'Random. High / Low both seen.',
  },
  {
    id: 's-paddr',
    signal: 'paddr[31:0]',
    signalKind: 'bus',
    coveragePercent: 42,
    isAdequate: false,
    note: 'Sparse — only 3 address ranges seen',
  },
  {
    id: 's-psel',
    signal: 'psel',
    signalKind: 'input',
    coveragePercent: 79,
    isAdequate: true,
    note: 'APB select — adequate.',
  },
  {
    id: 's-penable',
    signal: 'penable',
    signalKind: 'input',
    coveragePercent: 77,
    isAdequate: true,
    note: 'APB enable — adequate.',
  },
  {
    id: 's-intrmask',
    signal: 'intr_mask[3:0]',
    signalKind: 'bus',
    coveragePercent: 15,
    isAdequate: false,
    note: 'Very sparse — only 2/16 masks seen',
  },
];

export const SEED_TESTBENCH_ISSUES: readonly TestbenchIssue[] = [
  {
    level: 'warn',
    message:
      'paddr[31:0]: Only 3/256+ address regions exercised. Add targeted stimulus for regions 0x100–0x1FF.',
  },
  {
    level: 'warn',
    message: "intr_mask[3:0]: Corner value 4'hF not covered — all-ones mask not exercised.",
  },
  {
    level: 'info',
    message: 'wr_en and rd_en never simultaneously asserted — concurrent access not tested.',
  },
  {
    level: 'info',
    message: 'rst_n de-assertion at cycle 0 only — try mid-simulation reset.',
  },
];

export const SEED_EQUIVALENCE: readonly EquivalencePoint[] = [
  {
    id: 'e-result',
    output: 'result[31:0]',
    referenceSignal: 'alu_v1.result',
    implementationSignal: 'alu_v2.result',
    operationsCovered: 'ADD,SUB,AND,OR,XOR',
    status: ProofStatus.Proven,
    depth: 1,
  },
  {
    id: 'e-overflow',
    output: 'overflow',
    referenceSignal: 'alu_v1.ovf',
    implementationSignal: 'alu_v2.ovf',
    operationsCovered: 'ADD,SUB',
    status: ProofStatus.Proven,
    depth: 1,
  },
  {
    id: 'e-zero',
    output: 'zero_flag',
    referenceSignal: 'alu_v1.zf',
    implementationSignal: 'alu_v2.zf',
    operationsCovered: 'ALL',
    status: ProofStatus.Proven,
    depth: 1,
  },
  {
    id: 'e-carry',
    output: 'carry_flag',
    referenceSignal: 'alu_v1.cf',
    implementationSignal: 'alu_v2.cf',
    operationsCovered: 'ADD,SUB,SHIFT',
    status: ProofStatus.Falsified,
    depth: 1,
  },
  {
    id: 'e-neg',
    output: 'neg_flag',
    referenceSignal: 'alu_v1.nf',
    implementationSignal: 'alu_v2.nf',
    operationsCovered: 'ALL',
    status: ProofStatus.Proven,
    depth: 1,
  },
  {
    id: 'e-shift',
    output: 'shift_result',
    referenceSignal: 'alu_v1.shift',
    implementationSignal: 'alu_v2.shift',
    operationsCovered: 'SHL,SHR,SAR',
    status: ProofStatus.Bounded,
    depth: 4,
  },
];

export const SEED_EQUIVALENCE_CEX: EquivalenceCounterexample = {
  output: 'carry_flag',
  cycle: 1,
  stimulus: 'a=0xFFFFFFFF b=0x00000001 op=ADD',
  referenceValue: '1',
  implementationValue: '0',
  rootCause: 'alu_v2 uses unsigned carry; alu_v1 uses signed overflow flag — semantic difference.',
};

export const SEED_CLOCKS: readonly ClockDefinition[] = [
  {
    id: 'clk',
    name: 'clk',
    clockType: 'primary',
    factor: 1,
    isDefined: true,
    derivedFrom: null,
    issue: null,
  },
  {
    id: 'clk_div2',
    name: 'clk_div2',
    clockType: 'derived',
    factor: 2,
    isDefined: true,
    derivedFrom: 'clk',
    issue: null,
  },
  {
    id: 'async_clk',
    name: 'async_clk',
    clockType: 'async',
    factor: null,
    isDefined: false,
    derivedFrom: null,
    issue: 'no driver',
  },
];

export const SEED_COMBO_LOOPS: readonly ComboLoop[] = [
  {
    id: 'L0',
    length: 3,
    path: ['comb_a', 'comb_b', 'comb_c', 'comb_a'],
    isCut: false,
  },
  { id: 'L1', length: 2, path: ['x_gate', 'y_gate', 'x_gate'], isCut: true },
];

export const SEED_LOOP_HEATMAP: readonly LoopHeatmapEntry[] = [
  { signal: 'comb_a', intensity: 0.9 },
  { signal: 'comb_b', intensity: 0.8 },
  { signal: 'comb_c', intensity: 0.85 },
  { signal: 'x_gate', intensity: 0.5 },
  { signal: 'y_gate', intensity: 0.45 },
  { signal: 'sel', intensity: 0.1 },
  { signal: 'mux_o', intensity: 0.2 },
];
