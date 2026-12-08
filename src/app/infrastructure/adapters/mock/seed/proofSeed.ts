import { LogLevel, ProofStatus } from '@core/domain/enums';
import type {
  ConsoleLine,
  EngineJob,
  EngineSettings,
  ProofRunStatus,
  ProofStructureGraph,
  ProofThread,
  SetupStep,
  TclSession,
} from '@core/domain/models';

export const SEED_RUN_STATUS: ProofRunStatus = {
  isRunning: true,
  propertyCount: 128,
  jobsActive: 14,
  jobsTotal: 20,
  licensesUsed: 3,
  licensesTotal: 8,
  conclusive: 98,
  engineSummary: 'Hp(5) Ht(5) B(3) N(2)',
  elapsedSeconds: 252,
  memoryBytes: 2_576_980_378,
  progress: {
    proven: 0.48,
    falsified: 0.09,
    undetermined: 0.18,
    running: 0.14,
  },
};

export const SEED_THREADS: readonly ProofThread[] = [
  {
    id: 'T0',
    target: 'prove -all',
    status: ProofStatus.Running,
    engineMode: 'Hp(5) Ht(5) B(3) N(2)',
    completed: 98,
    total: 128,
    elapsedSeconds: 252,
  },
  {
    id: 'T1',
    target: 'grant_onehot',
    status: ProofStatus.Running,
    engineMode: 'Ht(5)',
    completed: 0,
    total: 1,
    elapsedSeconds: 38,
  },
  {
    id: 'T2',
    target: 'no_starvation',
    status: ProofStatus.Running,
    engineMode: 'N(6)',
    completed: 0,
    total: 1,
    elapsedSeconds: 45,
  },
  {
    id: 'T3',
    target: 'ro_field_immutable',
    status: ProofStatus.Proven,
    engineMode: 'N(3)',
    completed: 1,
    total: 1,
    elapsedSeconds: 31,
  },
];

export const SEED_ENGINE_JOBS: Readonly<Record<string, readonly EngineJob[]>> = {
  T0: [
    {
      id: '0',
      engine: 'Hp',
      mode: 'high',
      pid: '12480',
      status: ProofStatus.Running,
      depth: 42,
    },
    {
      id: '1',
      engine: 'Ht',
      mode: 'high',
      pid: '12481',
      status: ProofStatus.Running,
      depth: 38,
    },
    {
      id: '2',
      engine: 'B',
      mode: 'bounded',
      pid: '12482',
      status: ProofStatus.Running,
      depth: 17,
    },
    {
      id: '3',
      engine: 'N',
      mode: 'induction',
      pid: '12483',
      status: ProofStatus.Undetermined,
      depth: null,
    },
    {
      id: '4',
      engine: 'PRE',
      mode: 'preprocess',
      pid: null,
      status: ProofStatus.Proven,
      depth: null,
    },
  ],
  T1: [
    {
      id: '0',
      engine: 'Ht',
      mode: 'high',
      pid: '12490',
      status: ProofStatus.Running,
      depth: 28,
    },
  ],
  T2: [
    {
      id: '0',
      engine: 'N',
      mode: 'induction',
      pid: '12491',
      status: ProofStatus.Running,
      depth: 6,
    },
  ],
  T3: [
    {
      id: '0',
      engine: 'N',
      mode: 'induction',
      pid: null,
      status: ProofStatus.Proven,
      depth: 24,
    },
  ],
};

export const SEED_SETUP_STEPS: readonly SetupStep[] = [
  {
    index: 1,
    title: 'Analyze Design',
    command: 'analyze -v2k -sv top.v fifo_ctrl.v rr_arbiter.v csr_block.v',
    state: 'done',
  },
  {
    index: 2,
    title: 'Elaborate',
    command: 'elaborate -top top -create_related_covers',
    state: 'done',
  },
  {
    index: 3,
    title: 'Global Clock',
    command: 'clock clk -factor 1',
    state: 'done',
  },
  {
    index: 4,
    title: 'Global Reset',
    command: 'reset -expression {!rst_n}',
    state: 'done',
  },
  {
    index: 5,
    title: 'Proof Settings',
    command: 'set_engine_mode {Hp Ht B N}; set_prove_time_limit 300s',
    state: 'active',
  },
  { index: 6, title: 'Run Proof', command: 'prove -all -bg', state: 'pending' },
];

export const SEED_ENGINE_SETTINGS: EngineSettings = {
  engineMode: 'Hp Ht B N',
  orchestration: 'auto',
  proofTimeLimitSeconds: 300,
  perPropertyLimitSeconds: 60,
  maxJobs: 20,
  maxLicenses: 8,
  satSolver: 'CaDiCaL',
  smtSolver: 'Bitwuzla',
};

export const SEED_PROOF_STRUCTURE: ProofStructureGraph = {
  nodes: [
    {
      id: 'goal',
      label: 'top goal',
      role: 'goal',
      status: ProofStatus.Bounded,
      x: 0.5,
      y: 0.12,
    },
    {
      id: 'a-fifo',
      label: 'A: fifo',
      role: 'assume',
      status: ProofStatus.Proven,
      x: 0.25,
      y: 0.4,
    },
    {
      id: 'g-arb',
      label: 'G: arb.grant',
      role: 'guarantee',
      status: ProofStatus.Bounded,
      x: 0.5,
      y: 0.4,
    },
    {
      id: 'a-csr',
      label: 'A: csr',
      role: 'assume',
      status: ProofStatus.Proven,
      x: 0.75,
      y: 0.4,
    },
    {
      id: 'no-ovf',
      label: 'no_ovf',
      role: 'guarantee',
      status: ProofStatus.Proven,
      x: 0.25,
      y: 0.72,
    },
    {
      id: 'onehot',
      label: 'onehot',
      role: 'guarantee',
      status: ProofStatus.Bounded,
      x: 0.5,
      y: 0.72,
    },
    {
      id: 'reset-val',
      label: 'reset_val',
      role: 'guarantee',
      status: ProofStatus.Proven,
      x: 0.75,
      y: 0.72,
    },
  ],
  edges: [
    { from: 'goal', to: 'a-fifo' },
    { from: 'goal', to: 'g-arb' },
    { from: 'goal', to: 'a-csr' },
    { from: 'a-fifo', to: 'no-ovf' },
    { from: 'g-arb', to: 'onehot' },
    { from: 'a-csr', to: 'reset-val' },
  ],
};

let lineId = 0;
const line = (
  level: ConsoleLine['level'],
  message: string,
  timestamp: string | null = null,
  link?: ConsoleLine['link'],
): ConsoleLine => ({
  id: `log-${++lineId}`,
  level,
  message,
  timestamp,
  ...(link ? { link } : {}),
});

export const SEED_CONSOLE_LINES: readonly ConsoleLine[] = [
  line(LogLevel.Command, 'analyze -sv top.v fifo_ctrl.v rr_arbiter.v csr_block.v', '00:00:01'),
  line(LogLevel.Info, 'INFO (ANL008): analyzed 4 files, 0 errors'),
  line(LogLevel.Command, 'elaborate -top top', '00:00:03'),
  line(LogLevel.Ok, 'INFO (ELB101): elaboration complete — 128 properties bound'),
  line(LogLevel.Warn, 'WARN (CLK204): async_clk has no defined driver — clock_ctrl.v:42', null, {
    screenId: 'clock',
    label: 'clock_ctrl.v:42',
  }),
  line(LogLevel.Command, 'prove -all -bg', '00:00:08'),
  line(LogLevel.Info, 'INFO (IPF031): orchestration=auto, time_limit=300s, engine_mode={Hp Ht B N}'),
  line(LogLevel.Ok, 'PROVEN: u_fifo.no_overflow (Hp, 0.42s)'),
  line(LogLevel.Error, 'CEX: u_fifo.wptr_stable @ cycle 17 — view trace', null, {
    screenId: 'waveform',
    label: 'view trace',
  }),
  line(LogLevel.Info, 'INFO: 98/128 conclusive — proof running…'),
];

export const SEED_SESSIONS: readonly TclSession[] = [
  { id: 'S0', name: 'analysis_top', state: 'active' },
  { id: 'S1', name: 'arb_focus', state: 'idle' },
  { id: 'S2', name: 'remote@grid03', state: 'running' },
];

export const makeConsoleLine = line;
