import { ProofStatus, PropertyKind } from '@core/domain/enums';
import type { FormalProperty, PropertyGroup } from '@core/domain/models';

interface RawProperty {
  name: string;
  kind: PropertyKind;
  status: ProofStatus;
  bound: number | null;
  engine: string;
  elapsed: number;
  running?: boolean;
  traces?: number;
  task: string;
  tags?: string[];
  disabled?: boolean;
  sva?: string;
}

const build = (instance: string, module: string, raw: readonly RawProperty[]): PropertyGroup => ({
  instance,
  module,
  properties: raw.map<FormalProperty>((p, index) => ({
    id: `${instance}.${p.name}`,
    name: p.name,
    instance,
    module,
    kind: p.kind,
    status: p.status,
    bound: p.bound,
    engine: p.engine,
    elapsedSeconds: p.elapsed,
    isRunning: p.running ?? false,
    traceCount: p.traces ?? 0,
    task: p.task,
    tags: p.tags ?? [],
    isDisabled: p.disabled ?? false,
    sva: p.sva ?? defaultSva(p, index),
  })),
});

const defaultSva = (p: RawProperty, index: number): string => {
  const body =
    p.kind === PropertyKind.Cover
      ? 'count == DEPTH'
      : p.name.includes('overflow')
        ? '(wr_en && full) |-> ##1 !overflow'
        : 'req |-> ##[1:$] grant';

  return [
    `property ${p.name};`,
    '  @(posedge clk) disable iff (!rst_n)',
    `  ${body};`,
    'endproperty',
    `// bound at index ${index}`,
  ].join('\n');
};

export const SEED_PROPERTY_GROUPS: readonly PropertyGroup[] = [
  build('u_fifo', 'fifo_ctrl', [
    {
      name: 'no_overflow',
      kind: PropertyKind.Assert,
      status: ProofStatus.Proven,
      bound: null,
      engine: 'Hp (3)',
      elapsed: 0.42,
      task: 'embedded',
    },
    {
      name: 'no_underflow',
      kind: PropertyKind.Assert,
      status: ProofStatus.Proven,
      bound: null,
      engine: 'Hp (3)',
      elapsed: 0.38,
      task: 'embedded',
    },
    {
      name: 'wptr_stable',
      kind: PropertyKind.Assert,
      status: ProofStatus.Falsified,
      bound: 17,
      engine: 'B (2)',
      elapsed: 1.1,
      traces: 3,
      task: 'embedded',
      tags: ['QT'],
    },
    {
      name: 'rptr_gray',
      kind: PropertyKind.Assert,
      status: ProofStatus.Bounded,
      bound: 32,
      engine: 'N (4)',
      elapsed: 4.21,
      traces: 1,
      task: 'embedded',
    },
    {
      name: 'depth_cover',
      kind: PropertyKind.Cover,
      status: ProofStatus.Proven,
      bound: null,
      engine: 'PRE',
      elapsed: 0.05,
      traces: 1,
      task: 'embedded',
    },
    {
      name: 'full_flag_consistent',
      kind: PropertyKind.Assume,
      status: ProofStatus.Proven,
      bound: 8,
      engine: 'Hp (1)',
      elapsed: 0.12,
      task: 'embedded',
    },
  ]),
  build('u_arb', 'rr_arbiter', [
    {
      name: 'grant_onehot',
      kind: PropertyKind.Assert,
      status: ProofStatus.Running,
      bound: 28,
      engine: 'Ht (5)',
      elapsed: 12.4,
      running: true,
      task: 'arb',
    },
    {
      name: 'no_starvation',
      kind: PropertyKind.Liveness,
      status: ProofStatus.Undetermined,
      bound: null,
      engine: 'N (6)',
      elapsed: 45.0,
      running: true,
      task: 'arb',
    },
    {
      name: 'req_implies_grant',
      kind: PropertyKind.Assert,
      status: ProofStatus.Proven,
      bound: null,
      engine: 'Hp (4)',
      elapsed: 2.3,
      task: 'arb',
    },
    {
      name: 'fair_rotation_cover',
      kind: PropertyKind.Cover,
      status: ProofStatus.Falsified,
      bound: 9,
      engine: 'B (2)',
      elapsed: 0.88,
      traces: 2,
      task: 'arb',
      tags: ['TM'],
    },
    {
      name: 'legacy_check',
      kind: PropertyKind.Assert,
      status: ProofStatus.Error,
      bound: null,
      engine: '--',
      elapsed: 0,
      task: 'arb',
      disabled: true,
    },
  ]),
  build('u_csr', 'csr_block', [
    {
      name: 'reg_reset_value',
      kind: PropertyKind.Assert,
      status: ProofStatus.Proven,
      bound: null,
      engine: 'PRE',
      elapsed: 0.02,
      task: 'csr',
    },
    {
      name: 'rw_field_persist',
      kind: PropertyKind.Assert,
      status: ProofStatus.Proven,
      bound: null,
      engine: 'Hp (2)',
      elapsed: 1.45,
      task: 'csr',
    },
    {
      name: 'ro_field_immutable',
      kind: PropertyKind.Assert,
      status: ProofStatus.Bounded,
      bound: 24,
      engine: 'N (3)',
      elapsed: 3.1,
      traces: 1,
      task: 'csr',
    },
    {
      name: 'addr_decode_unique',
      kind: PropertyKind.Assert,
      status: ProofStatus.Proven,
      bound: null,
      engine: 'Hp (3)',
      elapsed: 0.91,
      task: 'csr',
    },
  ]),
];
