import type { RtlDesign, RtlLogic, RtlModule } from '@core/domain/models/schematic';

/**
 * A fully elaborated design, standing in for Slang and Yosys output.
 *
 * Slang and Yosys are native binaries and cannot run in a browser, so this
 * fixture is what exercises the schematic in the browser build. It is not a
 * decorative stub: it carries real bit-level nets, `dependencies` per module,
 * and an `inout` port, because those are exactly what the layout, the
 * driver/load resolution and the signal tracing consume. A fixture without
 * dependencies would make every block an opaque black box and the tracing code
 * would never be exercised at all.
 *
 * It mirrors the `soc_top` design used by the rest of the application, so
 * navigating from a property to its schematic lands somewhere recognisable.
 */

const bits = (prefix: string, count: number): string[] =>
  Array.from({ length: count }, (_, index) => `${prefix}#${index}`);

const FIFO_CTRL: RtlModule = {
  name: 'fifo_ctrl',
  source: { path: 'rtl/fifo/fifo_ctrl.v', line: 1 },
  ports: [
    { name: 'clk', direction: 'input', bits: ['clk#0'] },
    { name: 'rst_n', direction: 'input', bits: ['rst_n#0'] },
    { name: 'wr_en', direction: 'input', bits: ['wr_en#0'] },
    { name: 'rd_en', direction: 'input', bits: ['rd_en#0'] },
    { name: 'full', direction: 'output', bits: ['full#0'] },
    { name: 'empty', direction: 'output', bits: ['empty#0'] },
  ],
  instances: [],
  nets: [],
  dependencies: [
    {
      output: 'full',
      kind: 'register',
      inputs: ['clk', 'rst_n', 'wr_en', 'rd_en'],
      source: { path: 'rtl/fifo/fifo_ctrl.v', line: 14 },
    },
    {
      output: 'empty',
      kind: 'register',
      inputs: ['clk', 'rst_n', 'wr_en', 'rd_en'],
      source: { path: 'rtl/fifo/fifo_ctrl.v', line: 14 },
    },
  ],
};

const RR_ARBITER: RtlModule = {
  name: 'rr_arbiter',
  source: { path: 'rtl/arb/rr_arbiter.v', line: 1 },
  ports: [
    { name: 'clk', direction: 'input', bits: ['clk#0'] },
    { name: 'rst_n', direction: 'input', bits: ['rst_n#0'] },
    { name: 'req', direction: 'input', bits: bits('req', 4) },
    { name: 'grant', direction: 'output', bits: bits('grant', 4) },
  ],
  instances: [],
  nets: [],
  dependencies: [
    {
      output: 'grant',
      kind: 'register',
      inputs: ['clk', 'rst_n', 'req'],
      source: { path: 'rtl/arb/rr_arbiter.v', line: 9 },
    },
  ],
};

const CSR_BLOCK: RtlModule = {
  name: 'csr_block',
  source: { path: 'rtl/csr/csr_block.v', line: 1 },
  ports: [
    { name: 'clk', direction: 'input', bits: ['clk#0'] },
    { name: 'rst_n', direction: 'input', bits: ['rst_n#0'] },
    { name: 'paddr', direction: 'input', bits: bits('paddr', 32) },
    { name: 'psel', direction: 'input', bits: ['psel#0'] },
    { name: 'penable', direction: 'input', bits: ['penable#0'] },
    { name: 'prdata', direction: 'output', bits: bits('prdata', 32) },
    { name: 'req', direction: 'output', bits: bits('req', 4) },
  ],
  instances: [],
  nets: [],
  dependencies: [
    {
      output: 'prdata',
      kind: 'register',
      inputs: ['clk', 'rst_n', 'paddr', 'psel', 'penable'],
      source: { path: 'rtl/csr/csr_block.v', line: 11 },
    },
    {
      output: 'req',
      kind: 'combinational',
      inputs: ['paddr', 'psel'],
      source: { path: 'rtl/csr/csr_block.v', line: 20 },
    },
  ],
};

const CLOCK_CTRL: RtlModule = {
  name: 'clock_ctrl',
  source: { path: 'rtl/clk/clock_ctrl.v', line: 1 },
  ports: [
    { name: 'clk_in', direction: 'input', bits: ['clk_ref#0'] },
    { name: 'rst_n', direction: 'input', bits: ['rst_n#0'] },
    { name: 'clk_out', direction: 'output', bits: ['clk#0'] },
    // An inout exists deliberately: it resolves as both driver and load, which
    // is a distinct branch in the endpoint logic.
    { name: 'clk_mon', direction: 'inout', bits: ['clk_mon#0'] },
  ],
  instances: [],
  nets: [],
  dependencies: [
    {
      output: 'clk_out',
      kind: 'continuous',
      inputs: ['clk_in'],
      source: { path: 'rtl/clk/clock_ctrl.v', line: 12 },
    },
  ],
};

const SOC_TOP: RtlModule = {
  name: 'soc_top',
  source: { path: 'rtl/soc_top.v', line: 1 },
  ports: [
    { name: 'clk_ref', direction: 'input', bits: ['clk_ref#0'] },
    { name: 'rst_n', direction: 'input', bits: ['rst_n#0'] },
    { name: 'paddr', direction: 'input', bits: bits('paddr', 32) },
    { name: 'psel', direction: 'input', bits: ['psel#0'] },
    { name: 'penable', direction: 'input', bits: ['penable#0'] },
    { name: 'prdata', direction: 'output', bits: bits('prdata', 32) },
    { name: 'clk_mon', direction: 'inout', bits: ['clk_mon#0'] },
  ],
  instances: [
    {
      id: 'u_clk',
      name: 'u_clk',
      moduleType: 'clock_ctrl',
      source: { path: 'rtl/soc_top.v', line: 12 },
      connections: [
        {
          port: 'clk_in',
          name: 'clk_ref',
          direction: 'input',
          bits: ['clk_ref#0'],
        },
        { port: 'rst_n', name: 'rst_n', direction: 'input', bits: ['rst_n#0'] },
        { port: 'clk_out', name: 'clk', direction: 'output', bits: ['clk#0'] },
        {
          port: 'clk_mon',
          name: 'clk_mon',
          direction: 'inout',
          bits: ['clk_mon#0'],
        },
      ],
    },
    {
      id: 'u_csr',
      name: 'u_csr',
      moduleType: 'csr_block',
      source: { path: 'rtl/soc_top.v', line: 18 },
      connections: [
        { port: 'clk', name: 'clk', direction: 'input', bits: ['clk#0'] },
        { port: 'rst_n', name: 'rst_n', direction: 'input', bits: ['rst_n#0'] },
        {
          port: 'paddr',
          name: 'paddr',
          direction: 'input',
          bits: bits('paddr', 32),
        },
        { port: 'psel', name: 'psel', direction: 'input', bits: ['psel#0'] },
        {
          port: 'penable',
          name: 'penable',
          direction: 'input',
          bits: ['penable#0'],
        },
        {
          port: 'prdata',
          name: 'prdata',
          direction: 'output',
          bits: bits('prdata', 32),
        },
        { port: 'req', name: 'req', direction: 'output', bits: bits('req', 4) },
      ],
    },
    {
      id: 'u_arb',
      name: 'u_arb',
      moduleType: 'rr_arbiter',
      source: { path: 'rtl/soc_top.v', line: 26 },
      connections: [
        { port: 'clk', name: 'clk', direction: 'input', bits: ['clk#0'] },
        { port: 'rst_n', name: 'rst_n', direction: 'input', bits: ['rst_n#0'] },
        { port: 'req', name: 'req', direction: 'input', bits: bits('req', 4) },
        {
          port: 'grant',
          name: 'grant',
          direction: 'output',
          bits: bits('grant', 4),
        },
      ],
    },
    {
      id: 'u_fifo',
      name: 'u_fifo',
      moduleType: 'fifo_ctrl',
      source: { path: 'rtl/soc_top.v', line: 32 },
      connections: [
        { port: 'clk', name: 'clk', direction: 'input', bits: ['clk#0'] },
        { port: 'rst_n', name: 'rst_n', direction: 'input', bits: ['rst_n#0'] },
        // The arbiter's grant[0]/grant[1] drive the FIFO enables, which gives
        // the tracer a genuine bit-level narrowing to follow.
        { port: 'wr_en', name: 'grant', direction: 'input', bits: ['grant#0'] },
        { port: 'rd_en', name: 'grant', direction: 'input', bits: ['grant#1'] },
        { port: 'full', name: 'full', direction: 'output', bits: ['full#0'] },
        {
          port: 'empty',
          name: 'empty',
          direction: 'output',
          bits: ['empty#0'],
        },
      ],
    },
  ],
  nets: [
    { name: 'clk_ref', bits: ['clk_ref#0'] },
    { name: 'rst_n', bits: ['rst_n#0'] },
    { name: 'clk', bits: ['clk#0'] },
    { name: 'clk_mon', bits: ['clk_mon#0'] },
    { name: 'paddr', bits: bits('paddr', 32) },
    { name: 'psel', bits: ['psel#0'] },
    { name: 'penable', bits: ['penable#0'] },
    { name: 'prdata', bits: bits('prdata', 32) },
    { name: 'req', bits: bits('req', 4) },
    { name: 'grant', bits: bits('grant', 4) },
    { name: 'full', bits: ['full#0'] },
    { name: 'empty', bits: ['empty#0'] },
  ],
  dependencies: [
    {
      output: 'prdata',
      kind: 'register',
      inputs: ['clk_ref', 'rst_n', 'paddr', 'psel', 'penable'],
      source: { path: 'rtl/soc_top.v', line: 18 },
    },
  ],
};

export const FIXTURE_DESIGN: RtlDesign = {
  engine: 'fixture',
  topModule: 'soc_top',
  modules: [SOC_TOP, CLOCK_CTRL, CSR_BLOCK, RR_ARBITER, FIFO_CTRL],
  warnings: ['Slang is not available in the browser build; this is the bundled example design.'],
};

/**
 * `fifo_ctrl` elaborated to cells, standing in for a Yosys run.
 *
 * Covers each drawn symbol kind — register, arithmetic, compare, mux, gate —
 * so the logic view's outline code has something of every shape to render.
 */
const FIFO_LOGIC: RtlLogic = {
  module: 'fifo_ctrl',
  ports: [
    { id: 'port:clk', name: 'clk', direction: 'input', bits: 1 },
    { id: 'port:rst_n', name: 'rst_n', direction: 'input', bits: 1 },
    { id: 'port:wr_en', name: 'wr_en', direction: 'input', bits: 1 },
    { id: 'port:rd_en', name: 'rd_en', direction: 'input', bits: 1 },
    { id: 'port:full', name: 'full', direction: 'output', bits: 1 },
    { id: 'port:empty', name: 'empty', direction: 'output', bits: 1 },
  ],
  cells: [
    {
      id: 'cell:add',
      name: 'count_next',
      statement: 'count <= count + (wr_en && !full) - (rd_en && !empty)',
      label: '+',
      detail: '$add',
      type: '$add',
      symbol: 'arithmetic',
      source: { path: 'rtl/fifo/fifo_ctrl.v', line: 20 },
      pins: [
        {
          name: 'A',
          label: 'a',
          direction: 'input',
          bits: 5,
          net: 'count',
          constant: null,
        },
        {
          name: 'B',
          label: 'b',
          direction: 'input',
          bits: 5,
          net: null,
          constant: "5'd1",
        },
        {
          name: 'Y',
          label: 'y',
          direction: 'output',
          bits: 5,
          net: 'count_next',
          constant: null,
        },
      ],
    },
    {
      id: 'cell:count',
      name: 'count',
      statement: 'always_ff @(posedge clk or negedge rst_n)',
      label: 'DFF',
      detail: '$adff',
      type: '$adff',
      symbol: 'register',
      source: { path: 'rtl/fifo/fifo_ctrl.v', line: 13 },
      pins: [
        {
          name: 'CLK',
          label: 'clk',
          direction: 'input',
          bits: 1,
          net: 'clk',
          constant: null,
        },
        {
          name: 'ARST',
          label: 'rst',
          direction: 'input',
          bits: 1,
          net: 'rst_n',
          constant: null,
        },
        {
          name: 'D',
          label: 'd',
          direction: 'input',
          bits: 5,
          net: 'count_next',
          constant: null,
        },
        {
          name: 'Q',
          label: 'q',
          direction: 'output',
          bits: 5,
          net: 'count',
          constant: null,
        },
      ],
    },
    {
      id: 'cell:eq_full',
      name: 'full',
      statement: 'assign full = (count == DEPTH)',
      label: '=',
      detail: '$eq',
      type: '$eq',
      symbol: 'compare',
      source: { path: 'rtl/fifo/fifo_ctrl.v', line: 24 },
      pins: [
        {
          name: 'A',
          label: 'a',
          direction: 'input',
          bits: 5,
          net: 'count',
          constant: null,
        },
        {
          name: 'B',
          label: 'b',
          direction: 'input',
          bits: 5,
          net: null,
          constant: "5'd16",
        },
        {
          name: 'Y',
          label: 'y',
          direction: 'output',
          bits: 1,
          net: 'full',
          constant: null,
        },
      ],
    },
    {
      id: 'cell:eq_empty',
      name: 'empty',
      statement: 'assign empty = (count == 0)',
      label: '=',
      detail: '$eq',
      type: '$eq',
      symbol: 'compare',
      source: { path: 'rtl/fifo/fifo_ctrl.v', line: 25 },
      pins: [
        {
          name: 'A',
          label: 'a',
          direction: 'input',
          bits: 5,
          net: 'count',
          constant: null,
        },
        {
          name: 'B',
          label: 'b',
          direction: 'input',
          bits: 5,
          net: null,
          constant: "5'd0",
        },
        {
          name: 'Y',
          label: 'y',
          direction: 'output',
          bits: 1,
          net: 'empty',
          constant: null,
        },
      ],
    },
    {
      id: 'cell:wr_gate',
      name: 'wr_ok',
      statement: 'wr_en && !full',
      label: '&',
      detail: '$and',
      type: '$and',
      symbol: 'gate',
      source: { path: 'rtl/fifo/fifo_ctrl.v', line: 18 },
      pins: [
        {
          name: 'A',
          label: 'a',
          direction: 'input',
          bits: 1,
          net: 'wr_en',
          constant: null,
        },
        {
          name: 'B',
          label: 'b',
          direction: 'input',
          bits: 1,
          net: 'full',
          constant: null,
        },
        {
          name: 'Y',
          label: 'y',
          direction: 'output',
          bits: 1,
          net: 'wr_ok',
          constant: null,
        },
      ],
    },
    {
      id: 'cell:sel',
      name: 'count_mux',
      statement: 'reset selects between zero and the counter',
      label: 'MUX',
      detail: '$mux',
      type: '$mux',
      symbol: 'mux',
      source: { path: 'rtl/fifo/fifo_ctrl.v', line: 15 },
      pins: [
        {
          name: 'A',
          label: 'a',
          direction: 'input',
          bits: 5,
          net: null,
          constant: "5'd0",
        },
        {
          name: 'B',
          label: 'b',
          direction: 'input',
          bits: 5,
          net: 'count_next',
          constant: null,
        },
        {
          name: 'S',
          label: 'sel',
          direction: 'input',
          bits: 1,
          net: 'rst_n',
          constant: null,
        },
        {
          name: 'Y',
          label: 'y',
          direction: 'output',
          bits: 5,
          net: 'count_d',
          constant: null,
        },
      ],
    },
  ],
  connections: [
    {
      id: 'lc:1',
      net: 'clk',
      bits: 1,
      source: 'port:clk',
      sourcePin: 'clk',
      target: 'cell:count',
      targetPin: 'CLK',
    },
    {
      id: 'lc:2',
      net: 'rst_n',
      bits: 1,
      source: 'port:rst_n',
      sourcePin: 'rst_n',
      target: 'cell:count',
      targetPin: 'ARST',
    },
    {
      id: 'lc:3',
      net: 'rst_n',
      bits: 1,
      source: 'port:rst_n',
      sourcePin: 'rst_n',
      target: 'cell:sel',
      targetPin: 'S',
    },
    {
      id: 'lc:4',
      net: 'wr_en',
      bits: 1,
      source: 'port:wr_en',
      sourcePin: 'wr_en',
      target: 'cell:wr_gate',
      targetPin: 'A',
    },
    {
      id: 'lc:5',
      net: 'count',
      bits: 5,
      source: 'cell:count',
      sourcePin: 'Q',
      target: 'cell:add',
      targetPin: 'A',
    },
    {
      id: 'lc:6',
      net: 'count',
      bits: 5,
      source: 'cell:count',
      sourcePin: 'Q',
      target: 'cell:eq_full',
      targetPin: 'A',
    },
    {
      id: 'lc:7',
      net: 'count',
      bits: 5,
      source: 'cell:count',
      sourcePin: 'Q',
      target: 'cell:eq_empty',
      targetPin: 'A',
    },
    {
      id: 'lc:8',
      net: 'count_next',
      bits: 5,
      source: 'cell:add',
      sourcePin: 'Y',
      target: 'cell:sel',
      targetPin: 'B',
    },
    {
      id: 'lc:9',
      net: 'count_d',
      bits: 5,
      source: 'cell:sel',
      sourcePin: 'Y',
      target: 'cell:count',
      targetPin: 'D',
    },
    {
      id: 'lc:10',
      net: 'full',
      bits: 1,
      source: 'cell:eq_full',
      sourcePin: 'Y',
      target: 'port:full',
      targetPin: 'full',
    },
    {
      id: 'lc:11',
      net: 'full',
      bits: 1,
      source: 'cell:eq_full',
      sourcePin: 'Y',
      target: 'cell:wr_gate',
      targetPin: 'B',
    },
    {
      id: 'lc:12',
      net: 'empty',
      bits: 1,
      source: 'cell:eq_empty',
      sourcePin: 'Y',
      target: 'port:empty',
      targetPin: 'empty',
    },
    {
      id: 'lc:13',
      net: 'rd_en',
      bits: 1,
      source: 'port:rd_en',
      sourcePin: 'rd_en',
      target: 'cell:add',
      targetPin: 'B',
    },
  ],
  warnings: ['Yosys is not available in the browser build; this is the bundled example elaboration.'],
};

export const FIXTURE_LOGIC_BY_MODULE: Readonly<Record<string, RtlLogic>> = {
  fifo_ctrl: FIFO_LOGIC,
};
