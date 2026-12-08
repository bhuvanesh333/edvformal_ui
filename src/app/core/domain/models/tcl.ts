export type TclAppMode = 'FPV' | 'FCV';
export type TclSourceType = 'design' | 'property' | 'generic';
export type TclFpvMode = 'bounded_proof' | 'full_proof';
export type TclPropertyKind = 'all' | 'assert' | 'cover';
export type TclSolver = 'auto' | 'z3' | 'bitwuzla' | 'yices' | 'boolector';
export type TclFcvMode = 'check' | 'extraction';

export const TCL_SOURCE_FORMATS = ['sverilog', 'verilog', 'vhdl'] as const;
export const TCL_SOLVERS: readonly TclSolver[] = ['auto', 'z3', 'bitwuzla', 'yices', 'boolector'];

/** One `analyze` invocation — a design, property, or generic source group. */
export interface TclSourceEntry {
  readonly id: string;
  readonly type: TclSourceType;
  readonly format: string;
  /** Whitespace/newline separated file paths, one `analyze` call per entry. */
  readonly paths: string;
  readonly incdir: string;
  readonly define: string;
  readonly undefine: string;
  /** `-f <filelist>` — a file listing sources one per line, as an alternative
   * (or addition) to typing/browsing them individually via `paths`. */
  readonly fileList: string;
}

/** One `set_define NAME VALUE` (or `unset_define NAME` when `value` is empty). */
export interface TclDefineEntry {
  readonly id: string;
  readonly name: string;
  readonly value: string;
}

/** One `-parameter {NAME VALUE}` pair passed to `elaborate`. */
export interface TclParameterEntry {
  readonly id: string;
  readonly name: string;
  readonly value: string;
}

/** One `create_task NAME -tags {...}` declaration. */
export interface TclTaskEntry {
  readonly id: string;
  readonly name: string;
  readonly tags: string;
}

/** Full editable model behind the TCL script generator screen. */
export interface TclConfig {
  readonly filename: string;

  // Setup
  readonly workdir: string;
  readonly project: string;
  readonly appMode: TclAppMode;

  // Sources
  readonly sources: readonly TclSourceEntry[];
  /** Newline-separated auxiliary files, one `add_files` line each. */
  readonly addFiles: string;
  readonly defines: readonly TclDefineEntry[];

  // Elaboration / declarations
  readonly topModule: string;
  readonly parameters: readonly TclParameterEntry[];
  readonly clockName: string;
  readonly resetName: string;
  readonly resetActiveLow: boolean;

  // FPV settings
  readonly fpvMode: TclFpvMode;
  readonly depth: number | null;
  readonly coverCheck: boolean;
  readonly coverDepth: number | null;
  readonly propertyKind: TclPropertyKind;
  readonly solver: TclSolver;

  // Tasks
  readonly tasks: readonly TclTaskEntry[];
  readonly currentTask: string;

  // Scheduling / artifacts
  readonly jobs: string;
  readonly timeout: string;
  readonly propertyTimeout: number | null;
  readonly cache: boolean;
  readonly debugArtifacts: boolean;
  readonly keepOutput: boolean;

  // FCV settings
  readonly fcvMode: TclFcvMode;
  /** Only meaningful when `fcvMode` is `'extraction'`: complete extraction vs `-extract_only`. */
  readonly extractOnly: boolean;
  readonly connectivityFile: string;
  readonly version: string;
  readonly rtlName: string;

  // Execution
  readonly dryRun: boolean;
  readonly reportResults: boolean;

  /** Verbatim lines appended before `run_formal`, for commands the form doesn't model. */
  readonly extraScript: string;
}

export type TclValidationLevel = 'error' | 'warning' | 'ok';

export interface TclValidationIssue {
  readonly level: TclValidationLevel;
  readonly message: string;
  readonly field?: keyof TclConfig;
}

export interface TclValidationReport {
  readonly issues: readonly TclValidationIssue[];
  readonly errorCount: number;
  readonly warningCount: number;
  readonly isValid: boolean;
  readonly requiredComplete: number;
  readonly requiredTotal: number;
}
