import type { SbyExpect, SbyMode } from '../enums';

/** One line of the SymbiYosys `[engines]` section. */
export interface SbyEngine {
  readonly id: string;
  /** Engine driver: smtbmc | abc | aiger | btor. */
  readonly tool: SbyEngineTool;
  /** Raw extra flags, e.g. `--stept 5`. */
  readonly flags: string;
  /** Solver/mode argument, e.g. `z3`, `pdr`. */
  readonly solver: string;
}

export type SbyEngineTool = 'smtbmc' | 'abc' | 'aiger' | 'btor';

/** Solver choices per engine driver — drives the dependent dropdown. */
export const SBY_ENGINE_CATALOG: Readonly<Record<SbyEngineTool, readonly string[]>> = {
  smtbmc: ['z3', 'bitwuzla', 'yices', 'boolector', 'cvc4', 'cvc5'],
  abc: ['pdr', 'bmc3', 'sim3'],
  aiger: ['aigbmc', 'avy', 'suprove'],
  btor: ['btormc'],
};

export const SBY_ENGINE_TOOLS = Object.keys(SBY_ENGINE_CATALOG) as readonly SbyEngineTool[];

/** One entry of the `[files]` section. */
export interface SbyFileEntry {
  readonly id: string;
  readonly path: string;
  readonly isTop: boolean;
}

/** One entry of the `[overrides]` section — `task: key value`. */
export interface SbyOverride {
  readonly id: string;
  readonly task: string;
  readonly key: string;
  readonly value: string;
}

/** Full editable model behind the SBY config generator screen. */
export interface SbyConfig {
  readonly filename: string;

  // [options] — core
  readonly mode: SbyMode;
  readonly depth: number;
  readonly expect: SbyExpect;
  readonly timeout: number | null;
  readonly multiclock: boolean;
  readonly smtc: string;
  readonly tbtop: string;

  // [options] — assume/assert rewriting
  readonly assumeAsserts: boolean;
  readonly assertAssumes: boolean;
  readonly skipMissingFiles: boolean;

  // [options] — output
  readonly append: number | null;
  readonly waitForAllEngines: boolean;
  readonly generateFst: boolean;

  // [options] — mode specific
  readonly proveDepth: number | null;
  readonly coverAssert: boolean;

  readonly engines: readonly SbyEngine[];

  // [script]
  readonly useSlang: boolean;
  readonly pluginPath: string;
  readonly slangFlags: string;
  /** Whitespace/backslash separated file list handed to `read_slang`. */
  readonly slangFiles: string;
  readonly topModule: string;
  readonly extraScript: string;

  readonly files: readonly SbyFileEntry[];
  readonly overrides: readonly SbyOverride[];
}

/** Outcome of parsing an existing `.sby` file. */
export interface ParsedSby {
  readonly mode: string;
  readonly depth: string;
  readonly multiclock: boolean;
  readonly engines: readonly string[];
  readonly topModule: string;
  readonly files: readonly string[];
  readonly problems: readonly string[];
}

export type SbyValidationLevel = 'error' | 'warning' | 'ok';

export interface SbyValidationIssue {
  readonly level: SbyValidationLevel;
  readonly message: string;
  /** Config field the issue points at, when applicable. */
  readonly field?: keyof SbyConfig;
}

export interface SbyValidationReport {
  readonly issues: readonly SbyValidationIssue[];
  readonly errorCount: number;
  readonly warningCount: number;
  readonly isValid: boolean;
  /** Progress of the six mandatory fields, shown as `n/6` in the toolbar. */
  readonly requiredComplete: number;
  readonly requiredTotal: number;
}
