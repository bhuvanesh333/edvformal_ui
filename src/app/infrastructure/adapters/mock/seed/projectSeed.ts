import { SourceFileKind } from '@core/domain/enums';
import type { HierarchyNode, Project, SourceFile } from '@core/domain/models';

export const SEED_PROJECT: Project = {
  id: 'prj-soc-top',
  name: 'soc_top.fpv',
  root: '/home/eda/projects/soc_top',
  topModule: 'soc_top',
  revision: '#214',
};

export const SEED_SOURCE_FILES: readonly SourceFile[] = [
  {
    id: 'f-soc-top',
    name: 'soc_top.v',
    path: 'rtl/soc_top.v',
    kind: SourceFileKind.Rtl,
    isTop: true,
    lineCount: 312,
    sizeBytes: 9625,
    boundProperties: 128,
    hasWarning: false,
  },
  {
    id: 'f-fifo-ctrl',
    name: 'fifo_ctrl.v',
    path: 'rtl/fifo/fifo_ctrl.v',
    kind: SourceFileKind.Rtl,
    isTop: false,
    lineCount: 148,
    sizeBytes: 4198,
    boundProperties: 32,
    hasWarning: false,
  },
  {
    id: 'f-rr-arbiter',
    name: 'rr_arbiter.v',
    path: 'rtl/arb/rr_arbiter.v',
    kind: SourceFileKind.Rtl,
    isTop: false,
    lineCount: 96,
    sizeBytes: 2867,
    boundProperties: 24,
    hasWarning: false,
  },
  {
    id: 'f-csr-block',
    name: 'csr_block.v',
    path: 'rtl/csr/csr_block.v',
    kind: SourceFileKind.Rtl,
    isTop: false,
    lineCount: 204,
    sizeBytes: 6349,
    boundProperties: 40,
    hasWarning: false,
  },
  {
    id: 'f-clock-ctrl',
    name: 'clock_ctrl.v',
    path: 'rtl/clk/clock_ctrl.v',
    kind: SourceFileKind.Rtl,
    isTop: false,
    lineCount: 72,
    sizeBytes: 1945,
    hasWarning: true,
  },
  {
    id: 'f-soc-fpv',
    name: 'soc_fpv.sva',
    path: 'fv/soc_fpv.sva',
    kind: SourceFileKind.Sva,
    isTop: false,
    lineCount: 186,
    sizeBytes: 5632,
    hasWarning: false,
  },
  {
    id: 'f-fifo-props',
    name: 'fifo_props.sva',
    path: 'fv/props/fifo_props.sva',
    kind: SourceFileKind.Sva,
    isTop: false,
    lineCount: 94,
    sizeBytes: 2765,
    hasWarning: false,
  },
];

/** File contents keyed by basename, used by the editor and source browser. */
export const SEED_FILE_CONTENTS: Readonly<Record<string, string>> = {
  'fifo_ctrl.v': `module fifo_ctrl #(parameter DEPTH=16) (
  input  logic        clk,
  input  logic        rst_n,
  input  logic        wr_en,
  input  logic        rd_en,
  output logic        full,
  output logic        empty
);
  logic [4:0] count;
  logic [3:0] wr_ptr, rd_ptr;

  // FIFO occupancy counter
  always_ff @(posedge clk or negedge rst_n) begin
    if (!rst_n) begin
      wr_ptr <= '0;
      rd_ptr <= '0;
      count  <= '0;
    end else begin
      if (wr_en && !full)  wr_ptr <= wr_ptr + 1;
      if (rd_en && !empty) rd_ptr <= rd_ptr + 1;
      count <= count + (wr_en && !full) - (rd_en && !empty);
    end
  end

  assign full  = (count == DEPTH);
  assign empty = (count == 0);
endmodule
`,
  'soc_top.v': `module soc_top (
  input  logic         clk,
  input  logic         rst_n,
  input  logic [31:0]  paddr,
  input  logic         psel,
  input  logic         penable,
  output logic [31:0]  prdata
);
  fifo_ctrl  u_fifo (.clk, .rst_n, .wr_en, .rd_en, .full, .empty);
  rr_arbiter u_arb  (.clk, .rst_n, .req, .grant);
  csr_block  u_csr  (.clk, .rst_n, .paddr, .psel, .penable, .prdata);
endmodule
`,
  'rr_arbiter.v': `module rr_arbiter #(parameter N=4) (
  input  logic         clk,
  input  logic         rst_n,
  input  logic [N-1:0] req,
  output logic [N-1:0] grant
);
  logic [N-1:0] mask, masked_req;
  always_ff @(posedge clk or negedge rst_n)
    if (!rst_n) mask <= '1;
    else if (|grant) mask <= ~((grant << 1) - 1);
  assign masked_req = req & mask;
  assign grant = masked_req ? (masked_req & -masked_req)
                            : (req & -req);
endmodule
`,
  'csr_block.v': `module csr_block (
  input  logic         clk, rst_n,
  input  logic [31:0]  paddr,
  input  logic         psel, penable,
  output logic [31:0]  prdata
);
  logic [31:0] ctrl_reg, stat_reg, intr_mask;
  // address decode
  always_ff @(posedge clk) begin
    if (!rst_n) begin ctrl_reg<='0; intr_mask<='0; end
    else if (psel && penable)
      case (paddr[7:0])
        8'h00: ctrl_reg  <= paddr; // CTRL
        8'h08: intr_mask <= paddr; // MASK
      endcase
  end
endmodule
`,
  'soc_fpv.sva': `// Bind file for top-level formal properties
bind soc_top soc_fpv_props u_props (.*);

module soc_fpv_props (input logic clk, rst_n, full, empty,
                      input logic wr_en, rd_en);

  // FIFO never overflows
  a_no_overflow: assert property (
    @(posedge clk) disable iff (!rst_n)
    (wr_en && full) |-> ##1 !overflow );

  // Write pointer stable while not writing
  a_wptr_stable: assert property (
    @(posedge clk) disable iff (!rst_n)
    (!wr_en) |-> $stable(wr_ptr) );
endmodule
`,
  'clock_ctrl.v': `module clock_ctrl (
  input  logic clk_in,
  input  logic rst_n,
  output logic clk_div2,
  output logic async_clk
);
  logic toggle;
  always_ff @(posedge clk_in or negedge rst_n)
    if (!rst_n) toggle <= 1'b0;
    else        toggle <= ~toggle;

  assign clk_div2  = toggle;
  // NOTE: async_clk has no defined driver - reported by the clock checker.
  assign async_clk = 1'bz;
endmodule
`,
  'fifo_props.sva': `// FIFO-local property library
module fifo_props (input logic clk, rst_n,
                   input logic wr_en, rd_en, full, empty,
                   input logic [4:0] count);

  a_no_underflow: assert property (
    @(posedge clk) disable iff (!rst_n)
    (rd_en && empty) |-> ##1 !underflow );

  c_depth_cover: cover property (
    @(posedge clk) disable iff (!rst_n) count == 5'd16 );
endmodule
`,
};

export const SEED_HIERARCHY: readonly HierarchyNode[] = [
  {
    id: 'h-soc-top',
    label: 'soc_top',
    nodeKind: 'module',
    children: [
      {
        id: 'h-u-fifo',
        label: 'u_fifo',
        nodeKind: 'instance',
        moduleType: 'fifo_ctrl',
        children: [
          { id: 'h-u-fifo-ports', label: 'clk, rst_n', nodeKind: 'port' },
          { id: 'h-u-fifo-wrptr', label: 'wr_ptr[3:0]', nodeKind: 'signal' },
          { id: 'h-u-fifo-full', label: 'full', nodeKind: 'flop' },
        ],
      },
      {
        id: 'h-u-arb',
        label: 'u_arb',
        nodeKind: 'instance',
        moduleType: 'rr_arbiter',
        children: [],
      },
      {
        id: 'h-u-csr',
        label: 'u_csr',
        nodeKind: 'instance',
        moduleType: 'csr_block',
        children: [],
      },
    ],
  },
];
