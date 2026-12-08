/**
 * Virtual disk of `.sby` files used by the Open Project screen.
 *
 * These are parsed for real by `SbyParser` — the screen is not faking the
 * preview. When the HTTP adapter is wired to edvformal_server, the same parser
 * runs against files fetched from the server.
 */
export const SEED_SBY_FILES: Readonly<Record<string, string>> = {
  '/home/eda/projects/soc_top/soc_top.sby': `[options]
mode prove
depth 40
multiclock on

[engines]
smtbmc z3
abc pdr

[script]
read -formal soc_top.v
read -formal fifo_ctrl.v
read -formal rr_arbiter.v
read -formal csr_block.v
read -formal soc_fpv.sva
prep -top soc_top

[files]
rtl/soc_top.v
rtl/fifo/fifo_ctrl.v
rtl/arb/rr_arbiter.v
rtl/csr/csr_block.v
rtl/clk/clock_ctrl.v
fv/soc_fpv.sva
fv/props/fifo_props.sva
`,
  '/home/eda/projects/cpu_core/cpu_core.sby': `[options]
mode bmc
depth 60

[engines]
smtbmc --stbv bitwuzla

[script]
read -formal cpu_core.sv
read -formal alu.sv
read -formal regfile.sv
read -formal cpu_fpv.sva
prep -top cpu_core

[files]
rtl/cpu_core.sv
rtl/alu.sv
rtl/regfile.sv
rtl/decode.sv
fv/cpu_fpv.sva
`,
  '/home/eda/projects/dma_engine/dma_engine.sby': `[options]
mode prove
depth 30

[engines]
smtbmc --stept 5 z3
btor btormc

[script]
read -formal ../rtl/dma_engine.sv
read -formal ../rtl/dma_fsm.sv
read -formal ../include/dma_pkg.svh
read -formal ../fv/dma_fpv.sva
prep -top dma_engine

[files]
../rtl/dma_engine.sv
../rtl/dma_fsm.sv
../rtl/dma_desc.sv
../include/dma_pkg.svh
../fv/dma_fpv.sva
../fv/props/desc_props.sva
`,
};
