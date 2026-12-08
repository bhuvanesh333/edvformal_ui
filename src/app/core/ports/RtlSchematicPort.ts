import type { RtlDesign, RtlLogic } from '../domain/models/schematic';
import type { Result } from '../result/Result';

export interface RtlSchematicRequest {
  readonly projectId: string;
  /** Unused server-side today — edvformal_server resolves a project's own
   * workspace root from `projectId` instead of a raw path the client would
   * have to know. Kept optional for a future non-project (raw path) caller. */
  readonly workspaceRoot?: string;
  readonly rtlPath?: string | null;
  readonly sourceRoots?: readonly string[];
  readonly includeDirectories?: readonly string[];
  readonly defines?: readonly string[];
  readonly topModule?: string;
}

export interface RtlLogicRequest extends RtlSchematicRequest {
  readonly module: string;
  /**
   * The exact files this module is built from. Yosys compiles everything it is
   * given, so narrowing the list keeps unrelated testbench and analog sources
   * from failing the run.
   */
  readonly sourceFiles?: readonly string[];
  /**
   * When set, the response is one hierarchy level down from that instance
   * cell — the module it names, in the same whole-module shape, not
   * flattened — what clicking a block to "expand" it shows. Matches
   * Synopsys Verdi's "incrementally trace in schematic view" model: one
   * real level per click, not a single jump to fully-flattened gates.
   */
  readonly instanceCellId?: string;
  /**
   * Which module's own cell dict `instanceCellId` lives in. Omitted for a
   * cell directly in `module` itself; set to a *previous* expansion's own
   * `RtlLogic.module` when expanding a cell two or more levels deep.
   */
  readonly parentModule?: string;
}

export interface RtlEngineStatus {
  readonly available: boolean;
  readonly executable: string | null;
}

/**
 * Port: RTL elaboration for the schematic.
 *
 * `generate` returns the module hierarchy and net connectivity (Slang);
 * `logic` returns one module elaborated to cells (Yosys). Both are native
 * tools, so in the browser this is served by a fixture adapter and, for
 * `logic`, by edvformal_server running the real binary. `generate`/`status`
 * (the Slang connectivity view) have no server-side implementation yet —
 * building that is a separate, greenfield backend project.
 */
export interface RtlSchematicPort {
  status(request: RtlSchematicRequest): Promise<Result<RtlEngineStatus>>;
  generate(request: RtlSchematicRequest): Promise<Result<RtlDesign>>;
  logicStatus(request: RtlSchematicRequest): Promise<Result<RtlEngineStatus>>;
  logic(request: RtlLogicRequest): Promise<Result<RtlLogic>>;
}
